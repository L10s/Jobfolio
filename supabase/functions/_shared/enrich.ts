// Pure-ish enrichment steps shared by process-inbox and capture. lib.js is the same file the app uses.
import { L } from './mini-lib.ts';
// deno-lint-ignore no-explicit-any
type Job = Record<string, any>;

export const FIELD_KEYS: string[] = L.FIELD_KEYS;
const norm = (s: string) => String(s || '').toLowerCase().replace(/\s+/g, ' ');

// Only keep an AI-extracted value if it really appears in the source text.
export function validate(ai: Job, source: string): Job {
  const src = norm(source), digits = source.replace(/\D/g, '');
  const out: Job = {};
  for (const k of Object.keys(ai || {})) {
    const v = String(ai[k] ?? '').trim();
    if (!v || !FIELD_KEYS.includes(k)) continue;
    if (k === 'email' && !src.includes(v.toLowerCase())) continue;
    if (k === 'phone' && !digits.includes(v.replace(/\D/g, ''))) continue;
    if (['company', 'recruiterName'].includes(k) && !src.includes(norm(v))) continue;
    if (k === 'salary' && !(v.match(/\d+(\.\d+)?/g) || []).every((n) => src.includes(n))) continue;
    out[k] = v;
  }
  return out;
}

export async function claude(apiKey: string, model: string, system: string, content: unknown, max = 1500): Promise<string> {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model, max_tokens: max, system, messages: [{ role: 'user', content }] }),
  });
  if (!r.ok) throw new Error('Anthropic ' + r.status);
  const j = await r.json();
  return (j.content || []).find((c: Job) => c.type === 'text')?.text || '';
}

export function parseJson(t: string): Job {
  const s = String(t).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < 0) throw new Error('bad json');
  return JSON.parse(s.slice(a, b + 1));
}

const RULES = 'Use ONLY facts explicitly present in the material. Never invent or guess an email address, phone number, salary, company name, skill or number. Leave anything not stated empty.';

export async function aiExtract(apiKey: string, model: string, text: string): Promise<Job> {
  const sys = `You extract structured data from a job posting or recruiter message. ${RULES} Reply with one JSON object only with keys: ${FIELD_KEYS.filter((k) => k !== 'link').join(', ')}. skills is a comma separated string.`;
  return validate(parseJson(await claude(apiKey, model, sys, text.slice(0, 12000))), text);
}

// Read a screenshot or PDF into plain text. Returns '' if nothing legible.
export async function aiTranscribe(apiKey: string, model: string, mime: string, b64: string): Promise<string> {
  const block = mime === 'application/pdf'
    ? { type: 'document', source: { type: 'base64', media_type: mime, data: b64 } }
    : { type: 'image', source: { type: 'base64', media_type: mime, data: b64 } };
  return (await claude(apiKey, model, 'Transcribe all text in this job post exactly as written, in reading order. Do not add, summarise or guess. If there is no text, reply with NONE.', [block, { type: 'text', text: 'Transcribe.' }], 3000)).replace(/^NONE$/i, '').trim();
}

const SECRET_LINK = /^https?:\/\/(?:[a-z0-9-]+\.)*(?:linkedin\.com|lnkd\.in)\//i;

export async function fetchPage(url: string): Promise<{ text: string; via: string; fields: Job; note: string }> {
  const empty = { text: '', via: '', fields: {}, note: '' };
  try {
    const u = new URL(url);
    if (!/^https?:$/.test(u.protocol)) return { ...empty, note: 'Unsupported link' };
    // block private / internal targets (SSRF)
    if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/i.test(u.hostname) || !u.hostname.includes('.')) return { ...empty, note: 'Link not allowed' };
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(12000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; JobfolioBot/1.0)', accept: 'text/html' } });
    if (!r.ok) return { ...empty, note: `Page returned ${r.status}` };
    const html = (await r.text()).slice(0, 1_500_000);
    const p = L.parseJobPage(html, url);
    if (!p.text) return { ...empty, note: SECRET_LINK.test(url) ? 'LinkedIn does not let any app read this page' : 'Page had no readable job details' };
    return { text: p.text, via: p.via, fields: p.fields, note: '' };
  } catch (e) {
    return { ...empty, note: 'Could not open the link' };
  }
}

const has = (j: Job, k: string) => !!(j[k] && String(j[k]).trim());

// Decide what is still missing, in plain words.
export function issues(j: Job): string[] {
  return L.procIssues(j);
}

export type Ctx = { apiKey?: string; model: string; profile: Job; readAttachment?: (a: Job) => Promise<{ mime: string; b64: string } | null> };

// Prepare one job. Returns { job, changed } where only EMPTY fields were filled. Never deletes anything.
export async function enrich(job: Job, ctx: Ctx): Promise<{ job: Job; touched: string[] }> {
  const j: Job = structuredClone(job);
  const now = Date.now();
  const touched: string[] = [];
  j.src = j.src || {}; j.snapshot = j.snapshot || { captures: [] }; j.history = j.history || []; j.ft = j.ft || {};
  const notes: string[] = [];
  const caps: Job[] = j.snapshot.captures;
  const bodyOf = () => caps.map((c) => c.text || '').join('\n').replace(/https?:\/\/\S+/g, ' ').trim();

  // 1. screenshots / documents -> text
  for (const a of (j.attachments || [])) {
    if (a.read) continue;
    if (!ctx.apiKey) { notes.push('Screenshot saved. Add an Anthropic key on the server so it can be read.'); continue; }
    try {
      const f = ctx.readAttachment ? await ctx.readAttachment(a) : null;
      if (!f) { notes.push(`Could not open ${a.name}`); continue; }
      const t = await aiTranscribe(ctx.apiKey, ctx.model, f.mime, f.b64);
      a.read = true;
      if (t) { caps.push({ text: t, at: now, via: 'screenshot ' + a.name }); touched.push('snapshot'); } else notes.push(`No text found in ${a.name}`);
    } catch (_e) { notes.push(`Could not read ${a.name}`); }
  }

  // 2. only a link so far -> try to read the public page
  let pageFields: Job = {};
  if (bodyOf().length < 60 && j.link) {
    const pg = await fetchPage(j.link);
    if (pg.text) { caps.push({ text: pg.text, at: now, via: 'page ' + pg.via }); touched.push('snapshot'); pageFields = pg.fields || {}; }
    else if (pg.note) notes.push(pg.note);
  }

  // 3. page data and (when a key is set) AI fill the gaps. Rule-based extraction of raw posts runs in the app.
  const text = caps.map((c) => c.text || '').join('\n\n');
  let ai: Job = {};
  if (ctx.apiKey && bodyOf().length >= 60) {
    try { ai = await aiExtract(ctx.apiKey, ctx.model, text); } catch (_e) { notes.push('AI extraction unavailable'); }
  }
  const merged: Job = { ...ai, ...pageFields };
  if (j.link) { merged.linkKey = L.linkKey(j.link); merged.source = L.portalOf(j.link); }
  const filled = L.applyParsed(j, merged, 'posting');
  FIELD_KEYS.forEach((k) => { if (j[k] !== job[k]) { j.ft[k] = now; touched.push(k); } });
  if (!job.linkKey && j.linkKey) j.ft.linkKey = now;

  // 4. draft email (never overwrite one the user edited)
  if (!j.edited && (j.draftKind || 'application') === 'application' && j.role && (!j.body || filled)) {
    const d = L.buildDraft(j, ctx.profile || {});
    j.subject = d.subject; j.body = d.body; j.ft.subject = now; j.ft.body = now;
  }

  j.enrich = 'done';
  j.enrichNote = notes.join(' ');
  j.enrichedAt = now;
  j.ft.enrich = now; j.ft.enrichNote = now; j.ft.enrichedAt = now;
  j.history.push({ t: 'event', label: 'Prepared in background', note: filled ? `${filled} field${filled === 1 ? '' : 's'} filled` : 'Nothing new found', at: now });
  return { job: j, touched };
}
