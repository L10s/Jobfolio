// The small subset of the app's lib.js that the server needs. test/enrich.test.mjs checks it behaves like lib.js.
// Rule-based extraction of raw posts stays in the app (lib.js extractProfile): the app fills any item the server left raw.
// deno-lint-ignore-file no-explicit-any
const FIELD_KEYS = ['company', 'companyType', 'role', 'recruiterName', 'email', 'phone', 'location', 'workMode', 'empType', 'salary', 'experience', 'notice', 'skills', 'description', 'terms', 'source', 'link'];
const rxEsc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const parseList = (s: unknown) => String(s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
const matchSkills = (text: string, skills: string[]) => skills.filter((s) => s.length > 1 && new RegExp('(?<![A-Za-z0-9])' + rxEsc(s) + '(?![A-Za-z0-9])', 'i').test(text));

function linkKey(u: string): string {
  if (!u) return '';
  let m;
  if ((m = u.match(/linkedin\.com\/jobs\/view\/(?:[^/?]*-)?(\d{6,})/i)) || (m = u.match(/currentJobId=(\d{6,})/i))) return 'li-job:' + m[1];
  if ((m = u.match(/activity[-:](\d{10,})/i)) || (m = u.match(/ugcPost[-:](\d{10,})/i))) return 'li-post:' + m[1];
  if (/linkedin\.com\/(?:feed|in\/[^/]+\/?$|notifications|mynetwork|search)/i.test(u) || /linkedin\.com\/?(?:[?#].*)?$/i.test(u)) return ''; // feed/profile URLs name no post
  try { const x = new URL(u); return (x.host + x.pathname).replace(/\/$/, '').toLowerCase(); } catch { return u.toLowerCase(); }
}

const PORTALS: [RegExp, string][] = [[/linkedin\.com|lnkd\.in/i, 'LinkedIn'], [/naukri\.com/i, 'Naukri'], [/indeed\./i, 'Indeed'], [/foundit\.|monster/i, 'Foundit'], [/instahyre\.com/i, 'Instahyre'], [/wellfound\.com|angel\.co/i, 'Wellfound'], [/glassdoor\./i, 'Glassdoor']];
function portalOf(link: string): string {
  for (const [re, name] of PORTALS) if (re.test(link)) return name;
  return link ? 'Other' : '';
}

function applyParsed(j: any, p: any, provenance?: string): number {
  j.src = j.src || {};
  let filled = 0;
  FIELD_KEYS.forEach((k) => {
    const empty = !j[k] || (k === 'companyType' && j[k] === 'unknown');
    if (empty && p[k] && !(k === 'companyType' && p[k] === 'unknown')) { j[k] = p[k]; j.src[k] = provenance || 'posting'; filled++; }
  });
  if (p.linkKey && !j.linkKey) j.linkKey = p.linkKey;
  return filled;
}

function procIssues(j: any): string[] {
  const issues: string[] = [];
  const text = ((j.snapshot && j.snapshot.captures) || []).map((c: any) => c.text).join(' ').replace(/https?:\/\/\S+/g, '').trim();
  if (text.length < 40 && !(j.attachments && j.attachments.length) && !j.description) issues.push('Only a link was saved. Add the post text or a screenshot.');
  if (!j.role) issues.push('Position not found');
  if (!j.email) issues.push('No recruiter email in the post');
  if (!j.skills) issues.push('No skills captured');
  return issues;
}

const stripTags = (h: string) => String(h || '').replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

function parseJobPage(html: string, _url?: string): { text: string; fields: any; via: string } {
  html = String(html || '');
  const out: any = { text: '', fields: {}, via: 'page' };
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
  const find = (n: any): any => {
    if (!n || typeof n !== 'object') return null;
    if (Array.isArray(n)) { for (const x of n) { const r = find(x); if (r) return r; } return null; }
    return [].concat(n['@type'] || []).includes('JobPosting' as never) ? n : find(n['@graph']);
  };
  for (const b of blocks) {
    let data; try { data = JSON.parse(b.trim()); } catch { continue; }
    const jp = find(data);
    if (!jp) continue;
    const loc: any = [].concat(jp.jobLocation || [])[0];
    const addr = (loc && loc.address) || {};
    const sal = jp.baseSalary && jp.baseSalary.value;
    const f = out.fields;
    f.role = jp.title || '';
    f.company = (jp.hiringOrganization && (jp.hiringOrganization.name || jp.hiringOrganization)) || '';
    if (typeof f.company !== 'string') f.company = '';
    f.location = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ');
    f.empType = [].concat(jp.employmentType || []).join(', ').replace(/_/g, ' ').toLowerCase();
    if (jp.jobLocationType === 'TELECOMMUTE') f.workMode = 'Remote';
    if (sal && (sal.minValue || sal.value)) f.salary = [sal.minValue, sal.maxValue].filter(Boolean).join(' - ') + ' ' + (jp.baseSalary.currency || '') + (sal.unitText ? ' per ' + String(sal.unitText).toLowerCase() : '');
    f.description = stripTags(jp.description || '').slice(0, 4000);
    out.text = ['Job: ' + f.role, f.company && 'Company: ' + f.company, f.location && 'Location: ' + f.location, f.empType && 'Type: ' + f.empType, '', f.description].filter((x) => x !== false && x != null).join('\n');
    out.via = 'json-ld';
    Object.keys(f).forEach((k) => { if (!f[k]) delete f[k]; });
    return out;
  }
  const og = (n: string) => { const m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + n + '["\'][^>]+content=["\']([^"\']*)["\']', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + n + '["\']', 'i')); return m ? stripTags(m[1]) : ''; };
  const title = og('og:title') || ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
  const desc = og('og:description') || og('description');
  const body = stripTags(html).slice(0, 6000);
  const sparse = /sign in|log in|join now|authwall/i.test(body.slice(0, 400)) && body.length < 1500;
  if (!sparse && (title || desc) && (desc.length + body.length) > 200) { out.text = [title, desc, body].filter(Boolean).join('\n'); out.via = 'page-text'; }
  return out;
}

// Mirrors lib.js buildDraft (standard style).
const joinList = (a: string[]) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
function buildDraft(job: any, p: any): { subject: string; body: string } {
  p = p || {};
  const hay = [job.skills, job.description, job.raw].filter(Boolean).join('\n');
  const matched = matchSkills(hay, parseList(p.skills)).slice(0, 6);
  const role = (job.role || '').trim(), company = (job.company || '').trim();
  const fn = String(job.recruiterName || '').trim().split(/\s+/)[0] || '';
  const greet = fn ? `Hello ${fn},` : company ? `Hello ${company} Hiring Team,` : 'Hello,';
  const subject = role ? `Application for ${role}${p.name ? ' – ' + p.name : ''}` : `Job application${p.name ? ' – ' + p.name : ''}`;
  const paras = [greet, `I'm writing to apply for the ${role ? role + ' position' : 'open position'}${company ? ' at ' + company : ' you have posted'}.`];
  const mid: string[] = [];
  if (p.summary) mid.push(String(p.summary).trim());
  if (matched.length) mid.push(`Your requirements around ${joinList(matched)} align closely with my hands-on experience.`);
  if (p.certs) mid.push(`I also hold ${String(p.certs).trim()}.`);
  if (mid.length) paras.push(mid.join(' '));
  if (p.extra) paras.push(String(p.extra).trim());
  paras.push(`I have attached my resume for your review and would welcome the chance to discuss how I can contribute${company ? ' to ' + company : ''}. Please let me know a convenient time to speak.`);
  const sig = ['Thanks and regards,'];
  if (p.name) sig.push(p.name);
  const c = [p.phone, p.linkedin].map((x) => (x || '').trim()).filter(Boolean).join(' | ');
  if (c) sig.push(c);
  paras.push(sig.join('\n'));
  return { subject, body: paras.join('\n\n') };
}

export const L = { FIELD_KEYS, applyParsed, parseJobPage, procIssues, buildDraft, linkKey, portalOf, parseList, matchSkills, stripTags };
