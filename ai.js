/* Optional Claude helper. Runs only when you add an Anthropic API key in Settings.
   The key and all text stay in this browser and go straight to api.anthropic.com. */
(function (root) {
  'use strict';
  const KEY = 'jobfolio.ai.v2';
  const OLD = 'jobtrack.ai.v1';
  // Providers. Gemini, Groq and OpenRouter all have a free tier; "custom" is any OpenAI-compatible endpoint.
  const PROVIDERS = {
    gemini: { label: 'Google Gemini (free tier)', hint: 'Free key at aistudio.google.com/apikey', models: [['gemini-2.5-flash', 'Gemini 2.5 Flash'], ['gemini-2.5-flash-lite', 'Gemini 2.5 Flash-Lite (higher free limits)'], ['gemini-2.0-flash', 'Gemini 2.0 Flash']] },
    groq: { label: 'Groq (free tier)', hint: 'Free key at console.groq.com/keys', base: 'https://api.groq.com/openai/v1', models: [['llama-3.3-70b-versatile', 'Llama 3.3 70B'], ['llama-3.1-8b-instant', 'Llama 3.1 8B (fastest)'], ['openai/gpt-oss-120b', 'GPT-OSS 120B']] },
    openrouter: { label: 'OpenRouter (free models)', hint: 'Free key at openrouter.ai/keys. Model names ending in :free cost nothing', base: 'https://openrouter.ai/api/v1', models: [['meta-llama/llama-3.3-70b-instruct:free', 'Llama 3.3 70B (free)'], ['deepseek/deepseek-chat-v3.1:free', 'DeepSeek V3.1 (free)'], ['google/gemma-3-27b-it:free', 'Gemma 3 27B (free)']] },
    anthropic: { label: 'Anthropic Claude (paid)', hint: 'Key from console.anthropic.com', models: [['claude-sonnet-5-5', 'Sonnet 5.5 (balanced)'], ['claude-haiku-5-5', 'Haiku 5.5 (fastest, cheapest)'], ['claude-opus-5-5', 'Opus 5.5 (most capable)']] },
    custom: { label: 'Other (OpenAI-compatible)', hint: 'Any provider with an OpenAI-style API: Mistral, Cerebras, Together, a local Ollama and so on', models: [] },
  };
  let st = { provider: 'gemini', keys: {}, models: {}, customBase: '' };
  try {
    Object.assign(st, JSON.parse(localStorage.getItem(KEY) || 'null') || {});
    const old = JSON.parse(localStorage.getItem(OLD) || 'null');
    if (old && old.key && !st.keys.anthropic) { st.keys.anthropic = old.key; st.models.anthropic = old.model; if (!localStorage.getItem(KEY)) st.provider = 'anthropic'; }
  } catch (e) { /* none */ }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };
  const prov = () => PROVIDERS[st.provider] || PROVIDERS.gemini;
  const curModel = () => st.models[st.provider] || (prov().models[0] || [''])[0];
  const curKey = () => st.keys[st.provider] || '';

  const RULES = 'Use ONLY facts explicitly present in the material you are given. Never invent or guess an email address, phone number, salary, company name, skill, number or requirement. If something is not stated, leave it empty.';

  async function fail(r) {
    let m = r.statusText || 'Request failed';
    try { const j = await r.json(); const e = j.error || (Array.isArray(j) && j[0] && j[0].error); if (e && e.message) m = e.message; } catch (e) { /* ignore */ }
    if (r.status === 401 || r.status === 403) m = 'The API key was rejected';
    else if (r.status === 429) m = 'Free limit reached for now. Wait a minute or pick another provider';
    throw new Error(m);
  }

  async function complete(system, user, maxTokens) {
    const p = st.provider, key = curKey(), model = curModel();
    if (!key && p !== 'custom') throw new Error('Add your API key in Settings');
    if (p === 'anthropic') {
      const r = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model, max_tokens: maxTokens || 1200, system, messages: [{ role: 'user', content: user }] }),
      });
      if (!r.ok) await fail(r);
      const j = await r.json();
      return ((j.content || []).find((c) => c.type === 'text') || {}).text || '';
    }
    if (p === 'gemini') {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: user }] }], generationConfig: { maxOutputTokens: maxTokens || 1200, temperature: 0.2 } }),
      });
      if (!r.ok) await fail(r);
      const j = await r.json();
      return (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map((x) => x.text || '').join('');
    }
    const base = (p === 'custom' ? st.customBase : PROVIDERS[p].base || '').replace(/\/+$/, '');
    if (!base) throw new Error('Add the API base URL in Settings');
    const r = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: Object.assign({ 'content-type': 'application/json' }, key ? { Authorization: 'Bearer ' + key } : {}),
      body: JSON.stringify({ model, max_tokens: maxTokens || 1200, temperature: 0.2, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    });
    if (!r.ok) await fail(r);
    const j = await r.json();
    return (((j.choices || [])[0] || {}).message || {}).content || '';
  }

  function parseJson(t) {
    const s = String(t).replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b < 0) throw new Error('Unexpected reply from the AI');
    return JSON.parse(s.slice(a, b + 1));
  }

  const profileText = (p) => [
    p.name && `Name: ${p.name}`, p.summary && `Intro: ${p.summary}`, p.skills && `Skills: ${p.skills}`,
    p.certs && `Certifications: ${p.certs}`, p.extra && `Notes to include: ${p.extra}`, p.phone && `Phone: ${p.phone}`, p.linkedin && `LinkedIn: ${p.linkedin}`,
  ].filter(Boolean).join('\n');

  const jobText = (j) => [
    `Company: ${j.company || 'Undisclosed (recruiter)'}`, `Position: ${j.role || ''}`, j.recruiterName && `Recruiter: ${j.recruiterName}`,
    j.location && `Location: ${j.location}`, j.workMode && `Work mode: ${j.workMode}`, j.empType && `Employment type: ${j.empType}`,
    j.salary && `Salary: ${j.salary}`, j.experience && `Experience: ${j.experience}`, j.notice && `Notice period: ${j.notice}`,
    j.skills && `Skills required: ${j.skills}`, j.terms && `Terms: ${j.terms}`, j.description && `Summary: ${j.description}`,
  ].filter(Boolean).join('\n');

  // Pull structured fields from the text of a posting. Every value is checked against the source text.
  async function extract(raw) {
    const system = `You extract structured data from a job posting or recruiter message. ${RULES} Reply with one JSON object only, no commentary.`;
    const user = `Keys: company (string, only if the company is named), companyType ("direct" | "agency" | "independent" | "unknown"; agency = third-party staffing/consultancy, independent = freelance recruiter or individual HR), role, recruiterName, email, phone, location, workMode ("Remote" | "Hybrid" | "On-site" | ""), empType, salary (copy the wording), experience, notice, skills (array of short strings), description (max 70 words, summary of the role), terms (array of short strings: shifts, bond, relocation, other conditions).\n\nPOSTING:\n${raw.slice(0, 9000)}`;
    const o = parseJson(await complete(system, user, 1500));
    const low = raw.toLowerCase();
    const digits = (s) => (String(s).match(/\d+/g) || []);
    const out = {};
    const str = (k) => (typeof o[k] === 'string' ? o[k].trim() : '');
    ['role', 'recruiterName', 'location', 'empType', 'experience', 'notice', 'description'].forEach((k) => { if (str(k)) out[k] = str(k); });
    if (str('company') && low.includes(str('company').toLowerCase())) out.company = str('company');
    if (str('email') && low.includes(str('email').toLowerCase())) out.email = str('email').toLowerCase();
    if (str('phone') && digits(str('phone')).join('') && raw.replace(/\D/g, '').includes(digits(str('phone')).join(''))) out.phone = str('phone');
    if (str('salary') && digits(str('salary')).every((d) => low.includes(d))) out.salary = str('salary');
    if (['Remote', 'Hybrid', 'On-site'].includes(o.workMode)) out.workMode = o.workMode;
    if (['direct', 'agency', 'independent', 'unknown'].includes(o.companyType)) out.companyType = o.companyType;
    if (Array.isArray(o.skills)) out.skills = o.skills.filter((s) => typeof s === 'string' && s.trim()).slice(0, 25).join(', ');
    if (Array.isArray(o.terms)) out.terms = o.terms.filter((s) => typeof s === 'string' && s.trim()).slice(0, 6).join('\n');
    return out;
  }

  async function draft(job, profile, resumeText, style) {
    const words = style === 'concise' ? 110 : 170;
    const system = `You write job application emails for a candidate. ${RULES} Only claim skills and experience that appear in the candidate profile or resume text. Plain text, professional and specific to this role, under ${words} words, no placeholders, no flattery. The resume is attached to the email. Sign off with the candidate's name. Reply with one JSON object: {"subject": string, "body": string}.`;
    const user = `JOB:\n${jobText(job)}\n\nCANDIDATE:\n${profileText(profile)}\n\nRESUME TEXT:\n${(resumeText || '(not available)').slice(0, 6000)}`;
    const o = parseJson(await complete(system, user, 900));
    if (!o.subject || !o.body) throw new Error('Unexpected reply from the AI');
    return { subject: String(o.subject), body: String(o.body) };
  }

  async function followup(job, profile, context) {
    const system = `You write short follow-up emails for a job applicant. ${RULES} Polite and specific, under 90 words, plain text, no pressure. Refer to the role, the application date and any earlier message. Sign off with the candidate's name. Reply with one JSON object: {"subject": string, "body": string}.`;
    const user = `JOB:\n${jobText(job)}\n\nCANDIDATE:\n${profileText(profile)}\n\nORIGINAL EMAIL SENT:\nSubject: ${job.subject}\n${(job.body || '').slice(0, 1500)}\n\nCOMMUNICATION SO FAR:\n${context || 'No reply yet.'}\n\nDays since applying: ${Math.max(0, Math.round((Date.now() - (job.sentAt || job.appliedAt || Date.now())) / 86400000))}`;
    const o = parseJson(await complete(system, user, 700));
    if (!o.subject || !o.body) throw new Error('Unexpected reply from the AI');
    return { subject: String(o.subject), body: String(o.body) };
  }

  async function assess(job, profile, resumeText) {
    const system = `You compare a candidate's resume with a job posting and give an honest assessment. ${RULES} Only list a skill as matched if it appears in the resume text or candidate profile. Reply with one JSON object: {"score": number 0-100, "label": string (one short phrase), "matched": string[], "missing": string[], "suggestions": string[] (max 5, concrete resume improvements, never suggest claiming experience the candidate lacks), "summary": string (max 60 words)}.`;
    const user = `JOB:\n${jobText(job)}\n\nCANDIDATE:\n${profileText(profile)}\n\nRESUME TEXT:\n${(resumeText || '(not available)').slice(0, 8000)}`;
    const o = parseJson(await complete(system, user, 900));
    const arr = (x) => (Array.isArray(x) ? x.filter((s) => typeof s === 'string') : []);
    return { score: Math.max(0, Math.min(100, Math.round(Number(o.score) || 0))), label: String(o.label || ''), matched: arr(o.matched), missing: arr(o.missing), suggestions: arr(o.suggestions), summary: String(o.summary || ''), by: 'ai' };
  }

  root.AI = {
    PROVIDERS,
    enabled: () => (st.provider === 'custom' ? !!(st.customBase && curModel()) : !!curKey()),
    provider: () => st.provider,
    setProvider: (p) => { if (PROVIDERS[p]) { st.provider = p; persist(); } },
    key: () => curKey(),
    setKey: (k) => { st.keys[st.provider] = String(k || '').trim(); persist(); },
    model: curModel,
    setModel: (m) => { st.models[st.provider] = String(m || '').trim(); persist(); },
    customBase: () => st.customBase,
    setCustomBase: (u) => { st.customBase = String(u || '').trim(); persist(); },
    label: () => prov().label,
    extract, draft, followup, assess,
  };
})(typeof self !== 'undefined' ? self : this);
