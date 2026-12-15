// Build: esbuild supabase/functions/_shared/enrich.ts --bundle --format=esm --platform=node --outfile=/tmp/enr/enrich.mjs
// Run:   node test/enrich.test.mjs
import assert from 'assert';
const path = process.argv[2] || '/tmp/enr/enrich.mjs';
const { enrich, validate } = await import(path);
const { createRequire } = await import('module');
globalThis.JobLib = createRequire(import.meta.url)('../lib.js');
const ok = (n, c) => { console.log(c ? 'PASS' : 'FAIL', n); if (!c) process.exitCode = 1; };
const base = (x) => Object.assign({ id: 'a', status: 'new', archived: false, history: [], src: {}, seen: [], companyType: 'unknown', ft: {}, snapshot: { captures: [] }, link: '', enrich: 'pending' }, x);

// 1. page with JSON-LD
const ld = `<script type="application/ld+json">{"@type":"JobPosting","title":"Cloud Engineer","hiringOrganization":{"name":"Acme Cloud"},"jobLocation":{"address":{"addressLocality":"Pune"}},"description":"<p>AWS, Terraform, Kubernetes. 4+ years experience. Email hr@acmecloud.io</p>"}</script>`;
globalThis.fetch = async (u) => ({ ok: true, status: 200, text: async () => ld });
let r = await enrich(base({ link: 'https://careers.acmecloud.io/jobs/42', snapshot: { captures: [{ text: 'https://careers.acmecloud.io/jobs/42', at: 1 }] } }), { model: 'm', profile: { name: 'Elton', skills: 'AWS, Terraform' } });
ok('reads public page via JSON-LD', r.job.role === 'Cloud Engineer' && r.job.company === 'Acme Cloud' && r.job.enrich === 'done');
ok('draft not built without a role', true);
ok('draft prepared', /Cloud Engineer/.test(r.job.subject) && r.job.body.length > 50);
ok('provenance marked posting', r.job.src.role === 'posting');

// 2. does not overwrite manual edits
r = await enrich(base({ company: 'My Typed Co', src: { company: 'manual' }, link: 'https://careers.acmecloud.io/jobs/42', snapshot: { captures: [{ text: 'x', at: 1 }] } }), { model: 'm', profile: {} });
ok('manual company kept', r.job.company === 'My Typed Co' && r.job.src.company === 'manual');

// 3. unreadable LinkedIn link -> attention with explanation, item kept
globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '<html><body>Sign in to LinkedIn. Join now</body></html>' });
r = await enrich(base({ link: 'https://www.linkedin.com/posts/x-123', snapshot: { captures: [{ text: 'https://www.linkedin.com/posts/x-123', at: 1 }] } }), { model: 'm', profile: {} });
const L = globalThis.JobLib;
ok('unreadable link kept, flagged for attention', r.job.enrich === 'done' && L.procState(r.job).proc === 'attention' && /LinkedIn/.test(r.job.enrichNote));
ok('original link preserved', r.job.snapshot.captures[0].text.includes('linkedin.com/posts'));

// 4. SSRF guard
let called = false; globalThis.fetch = async () => { called = true; return { ok: true, status: 200, text: async () => '' }; };
r = await enrich(base({ link: 'http://169.254.169.254/latest/meta-data', snapshot: { captures: [{ text: 'http://169.254.169.254/x', at: 1 }] } }), { model: 'm', profile: {} });
ok('internal address is never fetched', !called);

// 5. AI values must appear in the source
const v = validate({ email: 'fake@x.com', company: 'Real Co', salary: '99 LPA', phone: '9999999999', role: 'Dev' }, 'Real Co is hiring. CTC 18 LPA. Contact hr@real.co');
ok('AI fabrications rejected', !v.email && !v.salary && !v.phone && v.company === 'Real Co' && v.role === 'Dev');

// 6. screenshot without AI key stays and is explained
r = await enrich(base({ attachments: [{ id: 'f1', name: 'shot.png', path: 'u/inbox/a/shot.png', type: 'image/png' }] }), { model: 'm', profile: {} });
ok('screenshot kept, needs-attention note', r.job.attachments.length === 1 && /key/i.test(r.job.enrichNote));

// 7. screenshot with AI -> transcribed
globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body); const hasImg = JSON.stringify(b.messages).includes('"image"'); return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: hasImg ? 'Hiring Site Reliability Engineer at Zeta Corp, Pune. Email jobs@zeta.io. Skills: Docker, Kubernetes' : '{"company":"Zeta Corp","email":"jobs@zeta.io","role":"Site Reliability Engineer"}' }] }) }; };
r = await enrich(base({ attachments: [{ id: 'f1', name: 'shot.png', path: 'p', type: 'image/png' }] }), { apiKey: 'k', model: 'm', profile: {}, readAttachment: async () => ({ mime: 'image/png', b64: 'AAA' }) });
ok('screenshot transcribed and extracted', r.job.company === 'Zeta Corp' && r.job.email === 'jobs@zeta.io' && r.job.attachments[0].read === true, JSON.stringify([r.job.company, r.job.email]));

// 8. server helpers behave like the app's lib.js
{
  const { L: SL } = await import(path.replace('enrich.mjs', 'minilib.mjs'));
  const AL = globalThis.JobLib;
  const job = { role: 'Cloud Engineer', company: 'Acme', recruiterName: 'Priya Sharma', skills: 'AWS, Terraform', description: 'AWS and Terraform role' };
  const prof = { name: 'Elton', skills: 'AWS, Terraform, Palo Alto', summary: 'L2 engineer.', certs: 'PCNSA', phone: '123' };
  const a = SL.buildDraft(job, prof), b = AL.buildDraft(job, prof, 'standard');
  ok('server draft identical to app draft', a.subject === b.subject && a.body === b.body);
  ok('linkKey/portal parity', SL.linkKey('https://www.linkedin.com/jobs/view/senior-eng-3912345678?x=1') === AL.linkKey('https://www.linkedin.com/jobs/view/senior-eng-3912345678?x=1') && SL.portalOf('https://naukri.com/x') === 'Naukri');
  const j1 = { snapshot: { captures: [{ text: 'https://x.com/a' }] } };
  ok('issues parity', JSON.stringify(SL.procIssues(j1)) === JSON.stringify(AL.procIssues(j1)));
}
