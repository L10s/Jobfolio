// Silent capture endpoint for "share to HTTP Shortcuts / Tasker / iOS Shortcuts".
// POST { token, text?, url?, title? }  ->  saves the item to your Inbox without opening the app, then prepares it.
// Authenticated by your personal capture token (Settings > Quick capture). Only ever adds an item.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
const FIELDS = ['company', 'companyType', 'role', 'recruiterName', 'email', 'phone', 'location', 'workMode', 'empType', 'salary', 'experience', 'notice', 'skills', 'description', 'terms', 'source', 'link'];
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type, authorization', 'access-control-allow-methods': 'POST, OPTIONS' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...cors } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  // deno-lint-ignore no-explicit-any
  let b: any = {};
  try { b = await req.json(); } catch { /* maybe form */ }
  const token = String(b.token || new URL(req.url).searchParams.get('token') || '');
  if (!/^[a-f0-9]{20,}$/i.test(token)) return json({ error: 'bad token' }, 401);
  const { data: prof } = await admin.from('profiles').select('user_id').eq('capture_token', token).maybeSingle();
  if (!prof) return json({ error: 'bad token' }, 401);

  const text = [b.title, b.text, b.url].filter(Boolean).join('\n').slice(0, 20000);
  if (!text.trim()) return json({ error: 'nothing to save' }, 400);
  const now = Date.now();
  const raw = text;
  // deno-lint-ignore no-explicit-any
  const job: any = {
    createdAt: now, updatedAt: now, status: 'new', archived: false, history: [], src: {}, seen: [], draftKind: 'application', resumeMode: 'default', notes: '', subject: '', body: '',
    snapshot: { captures: [{ text: raw, at: now, via: 'Quick capture' }] }, enrich: 'pending', linkKey: '', ft: {},
  };
  FIELDS.forEach((k) => { job[k] = ''; });
  job.companyType = 'unknown';
  job.link = (raw.match(/https?:\/\/\S+/) || [''])[0];
  job.history.push({ t: 'event', label: 'Discovered', note: 'Saved from quick capture', at: now });
  Object.keys(job).forEach((k) => { job.ft[k] = now; });

  const id = uid();
  const { error } = await admin.from('jobs').insert({ user_id: prof.user_id, id, data: job, rev: 1, link_key: null });
  if (error) {
    if (/duplicate|unique/i.test(error.message)) return json({ ok: true, duplicate: true });
    return json({ error: 'could not save' }, 500);
  }
  // prepare in the background; the response does not wait for it
  // deno-lint-ignore no-explicit-any
  const run = fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/process-inbox`, { method: 'POST', headers: { authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}` } }).catch(() => {});
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil?.(run);
  return json({ ok: true, id });
});
