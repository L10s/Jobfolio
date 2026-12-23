(() => {
  'use strict';
  const L = JobLib, G = Gmail, AIx = AI, C = Cloud, SC = SyncCore;
  const SMAP = Object.fromEntries(L.STATUSES.map((s) => [s.id, s.label]));
  const KEY_JOBS = 'jobtrack.jobs.v2', KEY_OLD = 'jobtrack.jobs.v1', KEY_PROFILE = 'jobtrack.profile.v1', KEY_UI = 'jobtrack.ui.v1';
  const TYPE_LABEL = { direct: 'Direct company', agency: 'Third-party agency', independent: 'Independent HR / recruiter', unknown: 'Not sure' };
  const TYPE_SHORT = { direct: 'Direct', agency: 'Agency', independent: 'Independent HR', unknown: '' };
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
  const PDFJS_WORKER = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const JSZIP = 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js';

  const FIELDS = [
    { k: 'company', l: 'Company', ph: 'Undisclosed (HR / Recruiter)' },
    { k: 'companyType', l: 'Recruiter type', type: 'select', opts: Object.entries(TYPE_LABEL) },
    { k: 'role', l: 'Position' },
    { k: 'recruiterName', l: 'Recruiter name' },
    { k: 'email', l: 'Recruiter email', input: 'email' },
    { k: 'phone', l: 'Recruiter phone' },
    { k: 'location', l: 'Location' },
    { k: 'workMode', l: 'Work arrangement', type: 'select', opts: [['', 'Not disclosed'], ['Remote', 'Remote'], ['Hybrid', 'Hybrid'], ['On-site', 'On-site']] },
    { k: 'empType', l: 'Employment type' },
    { k: 'salary', l: 'Salary / budget' },
    { k: 'experience', l: 'Experience' },
    { k: 'notice', l: 'Notice period' },
    { k: 'skills', l: 'Skills required', type: 'textarea', rows: 2, full: true },
    { k: 'description', l: 'Job summary', type: 'textarea', rows: 4, full: true },
    { k: 'terms', l: 'Terms and conditions', type: 'textarea', rows: 3, full: true },
    { k: 'source', l: 'Source', type: 'select', opts: [['', 'Not disclosed']].concat(L.SOURCES.map((s) => [s, s])) },
    { k: 'link', l: 'Original posting URL', full: true },
  ];
  const FIELD_KEYS = FIELDS.map((f) => f.k);
  const DRAFT_FIELDS = ['company', 'role', 'recruiterName', 'skills', 'description'];

  const DEFAULT_PROFILE = { name: '', weeklyGoal: '10', dailyMin: '10', dailyMax: '20', phone: '', linkedin: '', summary: '', skills: '', certs: '', extra: '', resume: null };

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const ICONS = {
    check: '<path d="M5 12l5 5 10-10"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    share: '<path d="M12 3v13M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    clipboard: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/>',
    refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5"/>',
    home: '<path d="M3 11l9-8 9 8M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    chart: '<path d="M4 20V4M4 20h16"/><path d="M8 16v-4M12 16V8M16 16v-6"/>',
    bell: '<path d="M6 9a6 6 0 1 1 12 0c0 6 2 7 2 8H4c0-1 2-2 2-8z"/><path d="M10 21h4"/>',
    inbox: '<path d="M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
    track: '<path d="M4 19V9M10 19V5M16 19v-7M22 19H2"/>',
    archive: '<rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4"/>',
    cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    phone: '<rect x="7" y="2" width="10" height="20" rx="2.5"/><path d="M11 18h2"/>',
    laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 20h20"/>',
    filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  };
  const ico = (n, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
  const hydrateIcons = (root = document) => $$('[data-ico]', root).forEach((e) => { e.innerHTML = ico(e.dataset.ico, 16); e.style.display = 'inline-flex'; });

  // ---------- storage ----------
  function load(key, fb) { try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fb; } catch (e) { return fb; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }

  const idb = {
    open() {
      return new Promise((res, rej) => {
        const r = indexedDB.open('jobtrack', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('files');
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    },
    async get(k) { const db = await this.open(); return new Promise((res, rej) => { const q = db.transaction('files').objectStore('files').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
    async set(k, v) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
    async del(k) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('files', 'readwrite'); t.objectStore('files').delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
  };

  // ---------- model ----------
  function normalizeJob(j) {
    const o = Object.assign({ src: {}, notes: '', subject: '', body: '', companyType: 'unknown', resumeMode: 'default', followUpAt: '', draftKind: 'application' }, j);
    FIELD_KEYS.forEach((k) => { if (o[k] == null) o[k] = ''; });
    o.status = L.normStatus(o.status || 'new');
    o.archived = !!o.archived;
    if (!o.snapshot) o.snapshot = { captures: o.jd ? [{ text: o.jd, at: o.createdAt || Date.now(), via: 'earlier version' }] : [] };
    o.history = (o.history || []).map((h) => (h.t ? h : { t: 'status', s: L.normStatus(h.s), label: SMAP[L.normStatus(h.s)] || '', at: h.at, note: h.note || '' }));
    if (o.jd && !o.description) o.description = '';
    return o;
  }
  const loadJobs = () => (load(KEY_JOBS, null) || load(KEY_OLD, [])).map(normalizeJob);
  const splitTomb = (all) => ({ live: all.filter((j) => !j.deleted), tomb: all.filter((j) => j.deleted) });

  const ui = load(KEY_UI, {});
  const state = {
    jobs: splitTomb(loadJobs()).live,
    profile: Object.assign({}, DEFAULT_PROFILE, load(KEY_PROFILE, {})),
    filter: 'all', q: '', f: { source: '', salary: '', from: '', to: '' },
    view: ui.view || (document.documentElement.dataset.view === 'pc' ? 'board' : 'list'), section: ui.section || 'inbox', page: ui.page || 'home', sel: null, tab: 'review', style: ui.style || 'standard',
    lastScan: ui.lastScan || 0, mailScan: ui.mailScan !== false, theme: ui.theme || 'dark', attach: ui.attach !== false, lastSync: ui.lastSync || 0, bannerOff: !!ui.bannerOff,
    fillFor: null, noteKind: 'Note', tomb: [],
  };
  let installEvt = null;
  const persistJobs = () => save(KEY_JOBS, state.jobs.concat(state.tomb));
  const persistProfile = () => save(KEY_PROFILE, state.profile);
  let jobsSync = null, profSync = null;
  const saveJobs = () => { persistJobs(); if (jobsSync) jobsSync.changed(); };
  const saveProfile = () => { persistProfile(); if (profSync) profSync.changed(); };
  const saveUi = () => save(KEY_UI, { page: state.page, section: state.section, view: state.view, style: state.style, theme: state.theme, attach: state.attach, lastSync: state.lastSync, lastScan: state.lastScan, mailScan: state.mailScan, bannerOff: state.bannerOff });
  const cur = () => state.jobs.find((j) => j.id === state.sel);
  const el = { layout: $('#layout'), panel: $('#panel'), list: $('#list'), chips: $('#chips'), summary: $('#summary'), q: $('#q'), metrics: $('#metrics'), banner: $('#banner') };

  // ---------- helpers ----------
  function rel(ts) {
    const m = Math.floor((Date.now() - ts) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return m + 'm ago';
    const h = Math.floor(m / 60);
    if (h < 24) return h + 'h ago';
    const d = Math.floor(h / 24);
    return d < 30 ? d + 'd ago' : new Date(ts).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }
  const stamp = (ts) => new Date(ts).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
  const dateOnly = (s) => new Date(s + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  const trunc = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
  const errText = (e) => ({ popup_closed: 'Sign-in window was closed', popup_failed_to_open: 'The sign-in window was blocked', access_denied: 'Access was denied', expired: 'Gmail session expired. Tap Sync to reconnect.' }[e && e.message] || (e && e.message) || 'Something went wrong');

  let toastT;
  function toast(msg, label, fn) {
    const t = $('#toast');
    t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button type="button">${esc(label)}</button>` : ''}`;
    t.classList.add('show');
    const b = $('button', t);
    if (b) b.onclick = () => { t.classList.remove('show'); fn && fn(); };
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), label ? 7000 : 2800);
  }

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall through */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme;
    const dark = state.theme === 'dark' || (state.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    const m = $('meta[name="theme-color"]');
    if (m) m.content = dark ? '#15121a' : '#f5f5f7';
    $$('#themeSeg button').forEach((b) => b.classList.toggle('on', b.dataset.v === state.theme));
  }

  const coLabel = (j) => L.coLabel(j);
  const log = (j, t, label, note, at) => { j.history.push({ t, label, note: note || '', at: at || Date.now(), s: t === 'status' ? label : undefined }); };

  // ---------- resumes ----------
  function loadScript(src) {
    return new Promise((res, rej) => {
      if ($(`script[src="${src}"]`)) return res();
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src));
      document.head.appendChild(s);
    });
  }
  async function readResumeText(file) {
    const n = file.name.toLowerCase();
    if (n.endsWith('.pdf') || file.type === 'application/pdf') {
      await loadScript(PDFJS);
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
      let t = '';
      for (let i = 1; i <= Math.min(doc.numPages, 6); i++) { const c = await (await doc.getPage(i)).getTextContent(); t += c.items.map((x) => x.str).join(' ') + '\n'; }
      return t.trim();
    }
    if (n.endsWith('.docx')) {
      await loadScript(JSZIP);
      const z = await window.JSZip.loadAsync(await file.arrayBuffer());
      const x = await z.file('word/document.xml').async('string');
      return x.replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim();
    }
    return '';
  }
  async function storeResume(key, file) {
    let text = '';
    try { text = await readResumeText(file); } catch (e) { /* keep empty */ }
    await idb.set(key, { name: file.name, type: file.type, blob: file, text, at: 0 });
    const meta = { name: file.name, size: file.size, type: file.type, hasText: !!text, at: Date.now() };
    await idb.set(key, { name: file.name, type: file.type, blob: file, text, at: meta.at });
    if (C.signedIn()) { try { meta.path = await C.upload(C.resumePath(key), file, file.type); } catch (e) { toast('Resume saved here, but upload failed. It will not reach your other devices yet.'); } }
    return meta;
  }
  // make sure a resume that was uploaded on another device is available on this one
  async function ensureResume(key, meta) {
    if (!meta || !meta.path || !C.signedIn()) return;
    try {
      const have = await idb.get(key);
      if (have && have.at === meta.at) return;
      const blob = await C.download(meta.path);
      const f = new File([blob], meta.name, { type: meta.type || blob.type });
      let text = ''; try { text = await readResumeText(f); } catch (e) { /* keep empty */ }
      await idb.set(key, { name: meta.name, type: meta.type, blob: f, text, at: meta.at });
    } catch (e) { /* offline: try again next time */ }
  }
  async function getResumeFor(j) {
    try {
      if (j.resumeMode === 'custom' && j.resumeCustom) { await ensureResume('resume:' + j.id, j.resumeCustom); const r = await idb.get('resume:' + j.id); if (r) return Object.assign({ mode: 'custom' }, r); }
      await ensureResume('resume', state.profile.resume);
      const d = await idb.get('resume');
      return d ? Object.assign({ mode: 'default' }, d) : null;
    } catch (e) { return null; }
  }
  const resumeLabel = (j) => (j.resumeMode === 'custom' && j.resumeCustom ? j.resumeCustom.name : state.profile.resume ? state.profile.resume.name : '');

  // ---------- job creation ----------
  const buildRuleDraft = (j, style) => L.buildDraft(j, state.profile, style || state.style);

  function createJob(parsed, via) {
    const now = Date.now();
    const j = normalizeJob({ id: L.uid(), createdAt: now, updatedAt: now, status: 'new', history: [], src: {}, snapshot: { captures: [{ text: parsed.raw, at: now, via }] } });
    FIELD_KEYS.forEach((k) => { j[k] = parsed[k] || ''; if (j[k] && !(k === 'companyType' && j[k] === 'unknown')) j.src[k] = 'posting'; });
    j.linkKey = parsed.linkKey || '';
    log(j, 'event', 'Discovered', `Saved from ${j.source || via}`, now);
    const d = buildRuleDraft(j);
    j.subject = d.subject; j.body = d.body;
    log(j, 'event', 'Draft created', '', now + 1);
    return j;
  }

  function mergeParsed(j, p, rawText, via) {
    let filled = 0;
    FIELD_KEYS.forEach((k) => {
      const empty = !j[k] || (k === 'companyType' && j[k] === 'unknown');
      if (empty && p[k] && !(k === 'companyType' && p[k] === 'unknown')) { j[k] = p[k]; j.src[k] = 'posting'; filled++; }
    });
    if (p.linkKey && !j.linkKey) j.linkKey = p.linkKey;
    if (rawText) j.snapshot.captures.push({ text: rawText, at: Date.now(), via });
    if (!j.edited && j.draftKind === 'application') { const d = buildRuleDraft(j); j.subject = d.subject; j.body = d.body; }
    log(j, 'event', 'Post text added', `${filled} field${filled === 1 ? '' : 's'} filled`);
    j.updatedAt = Date.now();
  }

  async function aiMerge(parsed, raw) {
    const ai = await AIx.extract(raw);
    Object.keys(ai).forEach((k) => { if (ai[k]) parsed[k] = ai[k]; });
    return parsed;
  }
  const hasBody = (p) => p.raw.replace(/https?:\/\/\S+/g, '').trim().length > 60;

  // screenshots / documents shared with a post are kept with the job and read in the background
  async function attachFiles(j, files) {
    j.attachments = j.attachments || [];
    for (const f of files) {
      const a = { id: L.uid(), name: f.name || 'shared-file', type: f.type || 'application/octet-stream', size: f.size || 0, at: Date.now() };
      try { await idb.set('att:' + j.id + ':' + a.id, { name: a.name, type: a.type, blob: f }); } catch (e) { /* storage full */ }
      if (C.signedIn()) { try { a.path = await C.upload(C.attachPath(j.id, a.id, a.name), f, a.type); } catch (e) { a.pending = true; } }
      j.attachments.push(a);
    }
    if (files.length && C.signedIn()) j.enrich = 'pending';
  }
  async function retryUploads() {
    if (!C.signedIn()) return;
    let any = false;
    for (const j of state.jobs) for (const a of (j.attachments || [])) {
      if (a.path) continue;
      try { const r = await idb.get('att:' + j.id + ':' + a.id); if (!r) continue; a.path = await C.upload(C.attachPath(j.id, a.id, a.name), r.blob, a.type); delete a.pending; j.enrich = 'pending'; any = true; } catch (e) { /* later */ }
    }
    if (any) { saveJobs(); C.kick(); }
  }
  async function openAttachment(j, id) {
    const a = (j.attachments || []).find((x) => x.id === id); if (!a) return;
    let blob = null;
    try { const r = await idb.get('att:' + j.id + ':' + a.id); blob = r && r.blob; } catch (e) { /* ignore */ }
    if (!blob && a.path && C.signedIn()) { try { blob = await C.download(a.path); } catch (e) { /* ignore */ } }
    if (!blob) { toast('File not available on this device yet'); return; }
    window.open(URL.createObjectURL(blob), '_blank');
  }

  async function intake(input, via, opts) {
    const o = opts || {};
    const files = (input && input.files) || [];
    let p = L.extractProfile(input);
    if (!p.raw.trim() && !files.length) return false;
    if (!p.raw.trim()) p.raw = '(' + files.length + ' file' + (files.length === 1 ? '' : 's') + ' shared)';
    if (AIx.enabled() && hasBody(p) && !C.signedIn()) {
      try { toast('Reading the post with AI…'); p = await aiMerge(p, p.raw); } catch (e) { toast('AI unavailable, used built-in rules: ' + errText(e)); }
    }
    if (!o.force) {
      const dup = L.findDuplicate(state.jobs, p);
      if (dup) { state.page = L.section(dup); state.section = state.page; render(); openJob(dup.id); toast('Already in your tracker', 'Add anyway', () => intake(input, via, { force: true })); return true; }
    }
    const j = createJob(p, via);
    if (files.length) await attachFiles(j, files);
    else if (C.signedIn() && !hasBody(p) && j.link) j.enrich = 'pending'; // link only: let the server try to read the page
    state.jobs.unshift(j);
    state.filter = 'all'; state.q = ''; el.q.value = ''; state.section = 'inbox'; state.page = 'inbox'; saveUi();
    saveJobs();
    render();
    openJob(j.id);
    if (j.enrich === 'pending') { C.kick(); toast('Saved. Preparing it in the background.'); }
    else if (!hasBody(p)) toast('Link saved. Paste the post text to fill in the details.');
    else toast('Saved to your Inbox. Apply whenever you are ready.');
    return true;
  }

  function setStatus(j, s, note, at) {
    if (j.status === s) return;
    const now = at || Date.now();
    j.status = s; j.updatedAt = Math.max(j.updatedAt || 0, now);
    if (s === 'applied') {
      if (!j.appliedAt) j.appliedAt = now;
      if (!j.followUpAt) j.followUpAt = L.addDays(L.todayStr(), 7);
      if (!j.resumeUsed) j.resumeUsed = { name: resumeLabel(j), mode: j.resumeMode };
    }
    log(j, 'status', SMAP[s], note || 'Updated by you', now);
    if (!j.archived && state.sel === j.id) { state.section = L.section(j); state.filter = 'all'; saveUi(); }
    saveJobs(); render();
  }

  // ---------- rendering ----------
  const statusTag = (s) => `<span class="tag"><i class="dot d-${s}"></i>${esc(SMAP[s])}</span>`;
  const isDue = (j) => L.followupDue(j);

  function visible() {
    const q = state.q.trim().toLowerCase();
    const f = state.f;
    const minLpa = parseFloat(f.salary);
    return state.jobs
      .filter((j) => L.section(j) === state.section)
      .filter((j) => state.filter === 'all' || (state.filter === 'followup' ? isDue(j) : state.filter === 'attention' ? L.procState(j).proc === 'attention' : state.filter === 'ready_review' ? L.procState(j).proc === 'ready' : state.filter === 'agent' ? !!j.agent : state.filter === 'lane_auto' ? L.laneOf(j) === 'auto' : state.filter === 'lane_you' ? L.laneOf(j) === 'you' : j.status === state.filter))
      .filter((j) => !q || [j.company, j.role, j.recruiterName, j.email, j.skills, j.notes, j.location].join(' ').toLowerCase().includes(q))
      .filter((j) => !f.source || j.source === f.source)
      .filter((j) => { if (isNaN(minLpa)) return true; const s = L.parseSalaryLpa(j.salary); return !!s && s.max >= minLpa; })
      .filter((j) => { const d = L.todayStr(new Date(j.appliedAt || j.createdAt)); return (!f.from || d >= f.from) && (!f.to || d <= f.to); })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }


  // ---------- dashboard hero: week strip, dot gauge, streak ----------
  const DAY = 864e5;
  const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); };
  function appliedAtOf(j) {
    const ts = (j.history || []).filter((h) => h.t === 'status' && (h.s === 'applied' || h.label === 'applied')).map((h) => h.at);
    if (j.appliedAt) ts.push(typeof j.appliedAt === 'number' ? j.appliedAt : Date.parse(j.appliedAt) || 0);
    ts.sort((x, y) => x - y);
    return ts[0] || (L.isSubmitted(j) ? j.updatedAt : 0);
  }
  // ---------- device view: laptop or phone, picked automatically, switchable from the E circle ----------
  const deviceAuto = () => (matchMedia('(pointer:coarse)').matches || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || innerWidth < 900 ? 'mobile' : 'pc');
  const deviceNow = () => { let o = ''; try { o = sessionStorage.getItem('jf.view') || ''; } catch (e) { /* ignore */ } return o === 'mobile' || o === 'pc' ? o : deviceAuto(); };
  function applyDevice() {
    const v = deviceNow(), root = document.documentElement;
    if (root.dataset.view !== v) root.dataset.view = v;
    const m = document.querySelector('meta[name=viewport]');
    if (m) m.setAttribute('content', v === 'pc' && deviceAuto() === 'mobile' ? 'width=1280' : 'width=device-width, initial-scale=1');
  }
  function toggleDevice() {
    const to = deviceNow() === 'pc' ? 'mobile' : 'pc';
    try { if (to === deviceAuto()) sessionStorage.removeItem('jf.view'); else sessionStorage.setItem('jf.view', to); } catch (e) { /* ignore */ }
    applyDevice(); state.view = to === 'pc' ? 'board' : 'list'; saveUi(); render(); toast(to === 'pc' ? 'Laptop view' : 'Phone view');
  }
  const isPc = () => document.documentElement.dataset.view === 'pc';
  function avBtn(cls) {
    const initial = (state.profile.name || 'E').trim().charAt(0).toUpperCase(), to = isPc() ? 'phone' : 'laptop';
    return `<button class="av-btn ${cls || ''}" data-act="toggle-view" aria-label="Switch to ${to === 'phone' ? 'phone' : 'laptop'} view" title="Switch to ${to === 'phone' ? 'phone' : 'laptop'} view"><span class="av-l">${esc(initial)}</span><span class="av-b">${ico(to, 11)}</span></button>`;
  }

  function todayStats() {
    const n = (v, d) => Math.max(1, parseInt(v, 10) || d);
    return L.dailyStats(state.jobs.filter((j) => !j.archived), Date.now(), n(state.profile.dailyMin, 10), n(state.profile.dailyMax, 20));
  }
  function todayLine() {
    const t = todayStats();
    return `Today <b>${t.applied}/${t.max}</b> applied${t.applied < t.min ? ' (minimum ' + t.min + ')' : ''} · ${t.auto} ready to auto-apply · ${t.you} need you`;
  }
  function renderHero() {
    const box = $('#hero'); if (!box) return;
    const J = state.jobs.filter((j) => !j.archived);
    const now = Date.now();
    const applied = {}; state.jobs.forEach((j) => { const t = appliedAtOf(j); if (t) { const k = dayKey(t); applied[k] = (applied[k] || 0) + 1; } });
    const saved = {}; state.jobs.forEach((j) => { if (j.createdAt) { const k = dayKey(j.createdAt); saved[k] = (saved[k] || 0) + 1; } });
    const days = []; for (let i = 6; i >= 0; i--) days.push(new Date(now - i * DAY));
    const week = days.reduce((n, d) => n + (applied[dayKey(d)] || 0), 0);
    let streak = 0; for (let i = 0; i < 400; i++) { const k = dayKey(now - i * DAY); if (applied[k]) streak++; else if (i === 0) continue; else break; }
    const goal = Math.max(1, parseInt(state.profile.weeklyGoal, 10) || 10);
    const total = J.length, submitted = J.filter(L.isSubmitted).length;
    const triaged = total ? J.filter((j) => j.status !== 'new').length / total : 0;
    const replyRate = submitted ? J.filter(L.hasResponse).length / submitted : 0;
    const pct = Math.round((week / goal) * 100);
    const hr = new Date().getHours();
    const hello = (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + (state.profile.name ? ', ' + state.profile.name.split(' ')[0] : '');
    const strip = days.map((d, i) => {
      const a = applied[dayKey(d)] || 0, today = i === 6;
      return `<div class="wd ${today ? 'today' : ''}"><span>${d.toLocaleDateString('en-US', { weekday: 'short' })}</span><i class="${a ? 'done' : ''}" title="${a ? a + ' applied' : ''}">${a ? ico('check', 16) : d.getDate()}</i></div>`;
    }).join('');
    const dueN = J.filter(isDue).length, intN = J.filter((x) => ['interview_scheduled', 'interview_completed'].includes(x.status)).length;
    const initial = (state.profile.name || 'J').trim().charAt(0).toUpperCase();
    const round = (act, extra, icon, label, hot, badge) => `<button class="rp-act ${hot ? 'hot' : ''}" data-act="${act}" ${extra}><span class="rp-circ">${ico(icon, 22)}${badge ? `<b>${badge}</b>` : ''}</span><span>${label}</span></button>`;
    box.innerHTML = `<div class="rp-card">
        <div class="rp-bar">${avBtn('rp-av')}<div class="rp-hello">${esc(hello)}</div><button class="rp-bell" data-act="settings-open" aria-label="Profile settings">${ico('gear', 20)}</button></div>
        <div class="rp-label">Applied this week</div>
        <div class="rp-big">${week}<span>/${goal}</span></div>
        <div class="rp-sub rp-today">${todayLine()}</div>
        <div class="rp-sub">${submitted} applied in total · ${J.filter(L.hasResponse).length} replies${streak ? ' · ' + streak + '-day streak' : ''}</div>
        <div class="rp-pipe"><div><b>${total}</b><small>Saved</small></div><div><b>${submitted}</b><small>Applied</small></div><div><b>${intN}</b><small>Interviews</small></div><div><b>${J.filter((x) => x.status === 'offer').length}</b><small>Offers</small></div></div>
        <div class="rp-acts">${round('add-open', '', 'plus', 'Add job', true)}${round('secs', 'data-sec="inbox"', 'inbox', 'Inbox', false, J.filter((x) => L.section(x) === 'inbox').length || '')}${round('goto-followups', '', 'cal', 'Follow-ups', false, dueN || '')}${round('page', 'data-page="insights"', 'chart', 'Insights')}</div>
      </div>
      <button class="rp-promo" data-act="${dueN ? 'goto-followups' : 'add-open'}"><span class="rp-pi">${ico(dueN ? 'mail' : 'plus', 20)}</span><span><b>${dueN ? dueN + ' follow-up' + (dueN === 1 ? '' : 's') + ' ready to send' : week >= goal ? 'Weekly goal reached' : (goal - week) + ' more to hit your weekly goal'}</b><small>${dueN ? 'A short nudge to HR often gets the reply' : 'Share a post or paste a job to keep moving'}</small></span></button>
      <div class="week-card"><div class="week">${strip}</div><div class="wk-note">${ico('check', 12)} days you applied</div></div>`;
  }

  const STAGE_RANK = { applied: 1, hr_contacted: 2, interview_scheduled: 3, interview_completed: 3, offer: 4 };
  function stepperHtml(j) {
    let reached = STAGE_RANK[j.status] || 0, end = '';
    if (j.status === 'rejected' || j.status === 'withdrawn' || j.status === 'on_hold') {
      reached = Math.max(1, ...(j.history || []).filter((h) => h.t === 'status').map((h) => STAGE_RANK[h.s] || 0));
      end = j.status === 'rejected' ? 'bad' : 'idle';
    }
    const labels = ['Applied', 'HR', 'Interview', 'Offer'];
    return `<span class="steps4 ${end}">${labels.map((l, i) => `<i class="${i < reached ? 'on' : ''} ${end && i === reached - 1 ? 'last' : ''}" title="${l}"></i>`).join('')}</span>`;
  }


  // ---------- pages ----------
  const fmtD = (t) => (t ? new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '');
  function tableHtml(jobs) {
    const arch = state.section === 'archive';
    return `<div class="tablewrap"><table class="tbl"><thead><tr><th>Role</th><th>Company</th><th>Status</th>${arch ? '' : '<th>Progress</th><th>Applied</th><th>Follow-up</th>'}<th>Updated</th>${arch ? '<th></th>' : ''}</tr></thead><tbody>${jobs.map((j) => `<tr class="trow ${state.sel === j.id ? 'sel' : ''}" data-act="open" data-id="${j.id}">
      <td class="t-main">${esc(j.role || 'Position not captured')}</td><td>${esc(coLabel(j))}</td><td>${statusTag(j.status)}</td>
      ${arch ? '' : `<td>${stepperHtml(j)}</td><td>${esc(fmtD(appliedAtOf(j)))}</td><td class="${isDue(j) ? 'fu' : ''}">${esc(j.followUpAt ? dateOnly(j.followUpAt) : '')}</td>`}
      <td>${esc(rel(j.updatedAt))}</td>${arch ? `<td><button class="btn sm" data-act="unarchive-id" data-id="${j.id}">Restore</button></td>` : ''}</tr>`).join('')}</tbody></table></div>`;
  }

  const PAGE_TITLE = { home: 'Home', inbox: 'Inbox', tracking: 'Tracking', archive: 'Archive', insights: 'Insights' };
  function renderNav() {
    $$('#nav button[data-sec], #nav button[data-page]').forEach((b) => b.classList.toggle('on', (b.dataset.sec || b.dataset.page) === state.page));
    $$('#nav [data-n]').forEach((n) => { const c = state.jobs.filter((j) => L.section(j) === n.dataset.n).length; n.textContent = c || ''; });
    const t = $('#pageTitle'); if (t) t.textContent = state.page === 'home' && isPc() ? 'Dashboard' : PAGE_TITLE[state.page] || '';
    const dp = $('#datePill'); if (dp) dp.textContent = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const av = $('#avSlot'); if (av) av.innerHTML = avBtn('');
    const due = state.jobs.filter((j) => !j.archived && isDue(j)).length, nd = $('#navDue'); if (nd) nd.textContent = due || '';
    const nc = $('#navCard');
    if (nc) nc.innerHTML = G.connected()
      ? `<b>Inbox scan is on</b><p>Watching ${esc(G.email() || 'your Gmail')} for portal and recruiter mail. Last checked ${esc(state.lastScan || state.lastSync ? rel(state.lastScan || state.lastSync) : 'not yet')}.</p><button class="btn sm primary" data-act="sync">Scan now</button>`
      : `<b>Connect Gmail</b><p>Let Jobfolio read job mail from Naukri, Indeed, LinkedIn and company sites, and tag each one.</p><button class="btn sm primary" data-act="settings-open">Connect</button>`;
  }
  function renderPages() {
    const list = ['inbox', 'tracking', 'archive'].includes(state.page);
    if (list) state.section = state.page;
    $('#pageHome').hidden = state.page !== 'home';
    $('#pageInsights').hidden = state.page !== 'insights';
    el.layout.hidden = !list;
    document.documentElement.dataset.page = state.page;
    const pc = isPc();
    $('#pcHome').hidden = !(pc && state.page === 'home');
    $('#pageHome').hidden = state.page !== 'home' || pc;
    if (state.page === 'home') { if (pc) renderPcHome(); else renderHome(); }
    if (state.page === 'insights') renderInsights();
  }

  function upcomingOf(j) {
    const out = [];
    if (j.interviewAt && j.status === 'interview_scheduled') out.push(Date.parse(j.interviewAt));
    (j.rounds || []).forEach((r) => { if (r.at && r.result === 'Pending') out.push(Date.parse(r.at)); });
    return out.filter((t) => !isNaN(t) && t >= Date.now() - 36e5).sort((x, y) => x - y)[0] || 0;
  }
  function homeItems() {
    const J = state.jobs.filter((j) => !j.archived), today = L.todayStr(), soon = L.addDays(today, 2);
    const items = [];
    J.filter(isDue).forEach((j) => items.push({ j, tone: 'bad', text: 'Follow up now', sub: j.followUpAt ? 'Due ' + dateOnly(j.followUpAt) : 'No reply after 5 days' }));
    J.filter((j) => j.nextAction && j.nextActionAt && j.nextActionAt <= soon).forEach((j) => items.push({ j, tone: j.nextActionAt < today ? 'bad' : 'warn', text: j.nextAction, sub: 'By ' + dateOnly(j.nextActionAt) }));
    J.forEach((j) => { const t = upcomingOf(j); if (t && t - Date.now() < 7 * DAY) items.push({ j, tone: 'ok', text: 'Interview ' + new Date(t).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }), sub: '' }); });
    J.forEach((j) => { if (L.laneOf(j) !== 'you') return; [['earlyBird', 'Early-bird closes'], ['deadline', 'Apply by']].forEach(([k, l]) => { const d = String(j[k] || '').slice(0, 10); if (d && d >= today && d <= soon) items.push({ j, tone: d === today ? 'bad' : 'warn', text: l + ' ' + dateOnly(d), sub: 'Needs you' }); }); });
    J.filter((j) => L.section(j) === 'inbox' && L.procState(j).proc === 'attention').forEach((j) => items.push({ j, tone: 'warn', text: 'Needs attention', sub: L.procState(j).issues[0] || '' }));
    const ready = J.filter((j) => L.section(j) === 'inbox' && L.procState(j).proc === 'ready').length;
    return { items, ready };
  }
  function needsHtml(items, ready) {
    return (items.slice(0, 8).map((it) => `<button class="need ${it.tone}" data-act="goto" data-id="${it.j.id}"><i>${esc((coLabel(it.j) || '?').charAt(0).toUpperCase())}</i><span class="need-main"><b>${esc(it.j.role || 'Position not captured')}</b><small>${esc(coLabel(it.j))}${it.sub ? ' · ' + esc(it.sub) : ''}</small></span><em>${esc(it.text)}</em></button>`).join('')
      + (ready ? `<button class="need ok" data-act="secs" data-sec="inbox"><i>${ico('inbox', 18)}</i><span class="need-main"><b>${ready} ready for review</b><small>Check the details and email, then apply</small></span><em>Open</em></button>` : '')) || '<p class="hint">Nothing is waiting on you.</p>';
  }
  function stripHtml() {
    const now = Date.now(), applied = {};
    state.jobs.forEach((j) => { const t = appliedAtOf(j); if (t) { const k = dayKey(t); applied[k] = (applied[k] || 0) + 1; } });
    return Array.from({ length: 7 }, (_, n) => new Date(now - (6 - n) * DAY)).map((d, i) => {
      const c = applied[dayKey(d)] || 0;
      return `<div class="wd ${i === 6 ? 'today' : ''}"><span>${d.toLocaleDateString('en-US', { weekday: 'short' })}</span><i class="${c ? 'done' : ''}" title="${c ? c + ' applied' : ''}">${c ? ico('check', 16) : d.getDate()}</i></div>`;
    }).join('');
  }

  // ---------- laptop dashboard ----------
  function pcRowsHtml() {
    const q = (state.pcQ || '').toLowerCase(), f = state.pcF || 'all', ev = [];
    state.jobs.forEach((j) => (j.history || []).forEach((h) => ev.push({ j, h })));
    ev.sort((x, y) => y.h.at - x.h.at);
    const rows = ev.filter(({ j, h }) => (f === 'all' || (f === 'status' ? h.t === 'status' : f === 'email' ? h.t === 'email' : h.t !== 'status' && h.t !== 'email'))
      && (!q || [j.role, j.company, j.source, h.label, h.note].join(' ').toLowerCase().includes(q))).slice(0, 14);
    if (!rows.length) return `<tr><td colspan="6" class="pc-empty">No activity yet. Add a job or let the inbox scan find your applications.</td></tr>`;
    return rows.map(({ j, h }) => {
      const d = new Date(h.at), st = j.status, tone = ['rejected', 'withdrawn'].includes(st) ? 'bad' : ['offer'].includes(st) ? 'ok' : ['interview_scheduled', 'interview_completed'].includes(st) ? 'hot' : 'mute';
      return `<tr data-act="goto" data-id="${j.id}"><td><span class="pc-ac"><i>${esc((coLabel(j) || '?').charAt(0).toUpperCase())}</i>${esc(h.t === 'status' ? 'Status: ' + (SMAP[h.s] || SMAP[h.label] || h.label) : h.label)}</span></td>
        <td>${esc(j.role || 'Position not captured')}<small>${esc(coLabel(j))}</small></td><td>${j.source ? `<span class="pc-tag">${esc(j.source)}</span>` : '<span class="pc-mute">–</span>'}</td>
        <td>${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</td><td>${d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}</td><td><span class="pc-pill ${tone}">${esc(SMAP[st] || st)}</span></td></tr>`;
    }).join('');
  }
  function renderPcHome() {
    const box = $('#pcHome'); if (!box) return;
    const J = state.jobs.filter((j) => !j.archived), now = Date.now(), pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
    const sub = J.filter(L.isSubmitted), resp = sub.filter(L.hasResponse);
    const ints = J.filter((x) => ['interview_scheduled', 'interview_completed'].includes(x.status)), offers = J.filter((x) => x.status === 'offer');
    const goal = Math.max(1, parseInt(state.profile.weeklyGoal, 10) || 10);
    const weeks = []; for (let i = 7; i >= 0; i--) { const end = now - i * 7 * DAY, start = end - 7 * DAY; weeks.push({ end, n: sub.filter((j) => { const t = appliedAtOf(j); return t > start && t <= end; }).length }); }
    const thisW = weeks[7].n, lastW = weeks[6].n, mx = Math.max(goal > 0 ? 1 : 1, ...weeks.map((w) => w.n)), tot = weeks.reduce((s, w) => s + w.n, 0);
    const delta = thisW - lastW;
    const hr = new Date().getHours(), nm = state.profile.name ? state.profile.name.split(' ')[0] : '';
    const hello = (hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening') + (nm ? ', ' + nm : '');
    const bars = weeks.map((w, i) => `<div class="pc-bar ${i === 7 ? 'now' : ''}" title="${w.n} applied, week to ${fmtD(w.end)}"><div class="pc-col"><i style="height:${Math.max(4, Math.round((w.n / mx) * 100))}%"></i>${i === 7 ? `<em>${w.n} this week</em>` : ''}</div><span>${fmtD(w.end)}</span></div>`).join('');
    const { items, ready } = homeItems();
    const sched = sub.filter((j) => j.status === 'applied' && !L.hasResponse(j) && j.followUpAt).sort((x, y) => (x.followUpAt < y.followUpAt ? -1 : 1));
    const today = L.todayStr(), tom = L.addDays(today, 1);
    const grp = (title, list) => (list.length ? `<div class="sch-g"><h5>${title}</h5>${list.slice(0, 4).map((j) => `<button class="sch" data-act="goto" data-id="${j.id}"><b>${esc(j.role || 'Position not captured')}</b><small>${esc(coLabel(j))}</small><span class="pc-tag ${j.followUpAt < today ? 'bad' : ''}">${j.followUpAt < today ? 'Overdue' : j.followUpAt === today ? 'Today' : dateOnly(j.followUpAt)}</span></button>`).join('')}</div>` : '');
    const schedHtml = grp('Due now', sched.filter((j) => j.followUpAt <= today)) + grp('Tomorrow', sched.filter((j) => j.followUpAt === tom)) + grp('Later', sched.filter((j) => j.followUpAt > tom)) || '';
    const card = (cls, icon, title, sub2, big, pill, foot, act) => `<div class="pc-kpi ${cls}"><div class="pc-kh"><span class="pc-ki">${ico(icon, 20)}</span><div><b>${title}</b><small>${sub2}</small></div></div><div class="pc-kv">${big}${pill ? `<span class="pc-delta">${pill}</span>` : ''}</div><button class="pc-kf" ${act}>${foot}${ico('arrow', 16)}</button></div>`;
    const mini = (l, n, s, hot) => `<button class="pc-mini ${hot ? 'hot' : ''}" data-act="secs" data-sec="tracking"><small>${l}</small><b>${n}</b><span>${s}</span></button>`;
    box.innerHTML = `<div class="pc-main">
      <div class="pc-head"><div><h2>Overview</h2><p>${esc(hello)}. Here is the summary of your job hunt.</p></div><div class="pc-head-r"><button class="pc-chip" data-act="export-csv">${ico('download', 14)} Export CSV</button><button class="pc-chip hot" data-act="add-open">${ico('plus', 14)} Add job</button></div></div>
      <div class="pc-kpis">
        ${card('hot', 'track', 'Applied this week', `Goal ${goal} a week`, `${thisW}<small>/${goal}</small>`, `${delta >= 0 ? '+' : ''}${delta} vs last week`, 'See tracking', 'data-act="secs" data-sec="tracking"')}
        ${card('', 'mail', 'Replies', `${pct(resp.length, sub.length)}% reply rate`, resp.length, sub.length ? `${resp.length} of ${sub.length}` : '', 'Review replies', 'data-act="secs" data-sec="tracking"')}
        ${card('', 'chart', 'Interviews and offers', `${offers.length} offer${offers.length === 1 ? '' : 's'} so far`, ints.length, offers.length ? `${offers.length} offer${offers.length === 1 ? '' : 's'}` : '', 'Analyze funnel', 'data-act="page" data-page="insights"')}
      </div>
      <div class="pc-two">
        <div class="pc-panel"><div class="pc-ph"><div><h3>Pipeline</h3><small>${J.length} saved opportunities</small></div><button class="pc-chip hot" data-act="add-open">${ico('plus', 14)} Add new</button></div>
          <div class="pc-minis">${mini('Saved', J.length, J.filter((x) => L.section(x) === 'inbox').length + ' in inbox')}${mini('Applied', sub.length, J.filter(L.isAwaiting).length + ' awaiting reply', true)}${mini('Interviews', ints.length, pct(ints.length, sub.length) + '% of applied')}${mini('Offers', offers.length, offers.length ? 'Congratulations' : 'Keep going')}</div></div>
        <div class="pc-panel"><div class="pc-ph"><div><h3>Applications per week</h3><div class="pc-total">${tot}<small>last 8 weeks</small></div></div><span class="pc-chip on">Weekly</span></div><div class="pc-chart">${bars}</div></div>
      </div>
      <div class="pc-panel"><div class="pc-ph"><h3>Recent activity</h3><div class="pc-tools"><label class="pc-search">${ico('search', 14)}<input id="pcActQ" placeholder="Search" value="${esc(state.pcQ || '')}" autocomplete="off"></label>
        <label class="pc-search"><select id="pcActF"><option value="all">All activity</option><option value="status" ${state.pcF === 'status' ? 'selected' : ''}>Status changes</option><option value="email" ${state.pcF === 'email' ? 'selected' : ''}>Emails</option><option value="event" ${state.pcF === 'event' ? 'selected' : ''}>Other</option></select></label></div></div>
        <table class="pc-tbl"><thead><tr><th>Activity</th><th>Job</th><th>Platform</th><th>Date</th><th>Time</th><th>Status</th></tr></thead><tbody id="pcRows">${pcRowsHtml()}</tbody></table></div>
    </div>
    <aside class="pc-rail">
      <div class="pc-panel"><div class="pc-ph"><h3>This week</h3><small>Last 7 days</small></div><div class="week">${stripHtml()}</div><div class="wk-note">${ico('check', 12)} days you applied</div></div>
      <div class="pc-panel"><div class="pc-ph"><h3>Needs your attention</h3></div><div id="pcNeeds">${needsHtml(items, ready)}</div></div>
      <div class="pc-panel"><div class="pc-ph"><h3>Follow-ups</h3><button class="pc-link" data-act="goto-followups">See all</button></div>${schedHtml || '<p class="hint">No follow-ups scheduled yet.</p>'}</div>
    </aside>`;
  }

  function renderHome() {
    const { items, ready } = homeItems();
    $('#needs').innerHTML = needsHtml(items, ready);
    void ((items.slice(0, 8).map((it) => `<button class="need ${it.tone}" data-act="goto" data-id="${it.j.id}"><i>${esc((coLabel(it.j) || '?').charAt(0).toUpperCase())}</i><span class="need-main"><b>${esc(it.j.role || 'Position not captured')}</b><small>${esc(coLabel(it.j))}${it.sub ? ' · ' + esc(it.sub) : ''}</small></span><em>${esc(it.text)}</em></button>`).join('')
      + (ready ? `<button class="need ok" data-act="secs" data-sec="inbox"><i>${ico('inbox', 18)}</i><span class="need-main"><b>${ready} ready for review</b><small>Check the details and email, then apply</small></span><em>Open</em></button>` : '')) || '');
    const ev = [];
    state.jobs.forEach((j) => (j.history || []).forEach((h) => ev.push({ j, h })));
    ev.sort((x, y) => y.h.at - x.h.at);
    $('#activity').innerHTML = ev.slice(0, 8).map(({ j, h }) => `<button class="act" data-act="goto" data-id="${j.id}"><span class="act-t">${esc(h.t === 'status' ? 'Status: ' + (SMAP[h.s] || SMAP[h.label] || h.label) : h.label)}</span><span class="act-s">${esc(j.role || 'Position not captured')} · ${esc(coLabel(j))}</span><small>${esc(rel(h.at))}</small></button>`).join('') || '<p class="hint">Activity appears here as you save and apply.</p>';
  }

  function renderInsights() {
    const J = state.jobs.filter((j) => !j.deleted), sub = J.filter(L.isSubmitted);
    const resp = sub.filter(L.hasResponse), ints = J.filter((j) => ['interview_scheduled', 'interview_completed', 'offer'].includes(j.status) || (j.rounds || []).length);
    const offers = J.filter((j) => j.status === 'offer' || j.offerDecision === 'Accepted');
    const days = [];
    sub.forEach((j) => { const a = appliedAtOf(j); const r = (j.history || []).filter((h) => h.t === 'status' && ['hr_contacted', 'interview_scheduled', 'rejected', 'offer'].includes(h.s)).map((h) => h.at).sort()[0]; if (a && r && r > a) days.push((r - a) / DAY); });
    const avg = days.length ? (days.reduce((x, y) => x + y, 0) / days.length).toFixed(1) + ' days' : 'n/a';
    const pct = (n, d) => (d ? Math.round((n / d) * 100) + '%' : '0%');
    const weeks = []; for (let i = 7; i >= 0; i--) { const end = Date.now() - i * 7 * DAY, start = end - 7 * DAY; weeks.push({ label: fmtD(start), n: sub.filter((j) => { const t = appliedAtOf(j); return t > start && t <= end; }).length }); }
    const mx = Math.max(1, ...weeks.map((w) => w.n));
    const bars = weeks.map((w, i) => { const hgt = Math.round((w.n / mx) * 110); return `<g><rect x="${i * 56 + 8}" y="${130 - hgt}" width="38" height="${hgt || 2}" rx="3" fill="${w.n ? 'var(--accent)' : 'var(--bg2)'}"/><text x="${i * 56 + 27}" y="${124 - hgt}" text-anchor="middle" class="ch-n">${w.n || ''}</text><text x="${i * 56 + 27}" y="148" text-anchor="middle" class="ch-l">${esc(w.label)}</text></g>`; }).join('');
    const stages = [['Saved', J.length], ['Applied', sub.length], ['Heard back', resp.length], ['Interviewing', ints.length], ['Offer', offers.length]];
    const top = Math.max(1, stages[0][1]);
    const funnel = stages.map(([l, n], i) => `<div class="fn"><span class="fn-l">${l}</span><div class="fn-bar"><i style="width:${Math.max(2, (n / top) * 100)}%"></i></div><span class="fn-n">${n}${i ? `<small>${pct(n, stages[i - 1][1])}</small>` : ''}</span></div>`).join('');
    const bySrc = {}; J.forEach((j) => { const s = j.source || 'Other'; (bySrc[s] = bySrc[s] || { saved: 0, applied: 0, replied: 0 }).saved++; if (L.isSubmitted(j)) bySrc[s].applied++; if (L.hasResponse(j)) bySrc[s].replied++; });
    const srcRows = Object.entries(bySrc).sort((x, y) => y[1].saved - x[1].saved).map(([s, v]) => `<tr><td>${esc(s)}</td><td>${v.saved}</td><td>${v.applied}</td><td>${v.replied}</td><td>${pct(v.replied, v.applied)}</td></tr>`).join('');
    const typ = {}; J.forEach((j) => { const k = TYPE_LABEL[j.companyType] || 'Not disclosed'; typ[k] = (typ[k] || 0) + 1; });
    $('#pageInsights').innerHTML = `<div class="kpis">${[['Jobs saved', J.length], ['Applied', sub.length], ['Reply rate', pct(resp.length, sub.length)], ['Avg. time to first reply', avg]].map(([l, v]) => `<div class="kpi"><div class="kv">${v}</div><div class="kl">${l}</div></div>`).join('')}</div>
      <div class="ins-grid"><div class="panelbox"><h3>Applications per week</h3><svg viewBox="0 0 456 156" class="chart" role="img" aria-label="Applications per week">${bars}</svg></div>
      <div class="panelbox"><h3>Pipeline</h3>${funnel}</div>
      <div class="panelbox"><h3>By source</h3>${srcRows ? `<table class="tbl small"><thead><tr><th>Source</th><th>Saved</th><th>Applied</th><th>Replied</th><th>Reply rate</th></tr></thead><tbody>${srcRows}</tbody></table>` : '<p class="hint">No data yet.</p>'}</div>
      <div class="panelbox"><h3>Direct vs agency</h3>${Object.entries(typ).map(([k, n]) => `<div class="fn"><span class="fn-l">${esc(k)}</span><div class="fn-bar"><i style="width:${Math.max(2, (n / Math.max(1, J.length)) * 100)}%"></i></div><span class="fn-n">${n}</span></div>`).join('') || '<p class="hint">No data yet.</p>'}</div></div>`;
  }

  function exportCsv() {
    const cols = ['company', 'role', 'status', 'recruiterName', 'email', 'phone', 'location', 'workMode', 'salary', 'source', 'link', 'followUpAt', 'priority', 'appliedVia', 'expectedCtc', 'offerCtc', 'notes'];
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['section', 'applied_on'].concat(cols)].concat(state.jobs.map((j) => [L.section(j), fmtD(appliedAtOf(j))].concat(cols.map((k) => j[k]))));
    const blob = new Blob([rows.map((r) => r.map(q).join(',')).join('\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'jobtrack-' + L.todayStr() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  }
  function remindDue() {
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      const due = state.jobs.filter((j) => !j.archived && isDue(j)).length; const k = 'jobtrack.notified'; const today = L.todayStr();
      if (due && localStorage.getItem(k) !== today) { new Notification('Jobfolio', { body: due + ' follow-up' + (due === 1 ? '' : 's') + ' due today', icon: 'icon-192.png' }); localStorage.setItem(k, today); }
    } catch (e) { /* not supported */ }
  }

  function renderMetrics() {
    const J = state.jobs.filter((j) => !j.archived);
    const inbox = J.filter((j) => L.section(j) === 'inbox');
    const cells = [
      ['In inbox', inbox.length], ['To review', inbox.filter((j) => L.procState(j).proc === 'ready').length],
      ['Attention', inbox.filter((j) => L.procState(j).proc === 'attention').length], ['Applied', J.filter(L.isSubmitted).length],
      ['Responses', J.filter(L.hasResponse).length],
      ['Interviews', J.filter((j) => j.status === 'interview_scheduled' || j.status === 'interview_completed').length],
      ['Offers', J.filter((j) => j.status === 'offer').length], ['Rejected', J.filter((j) => j.status === 'rejected').length],
    ];
    renderHero();
    el.metrics.innerHTML = cells.map(([l, v]) => `<div class="metric"><div class="num ${(l === 'Offers' || l === 'Attention') && v ? 'hot' : ''}">${v}</div><div class="micro">${l}</div></div>`).join('');
  }

  function renderChips() {
    const mine = state.jobs.filter((j) => L.section(j) === state.section);
    const counts = Object.fromEntries(L.STATUSES.map((s) => [s.id, 0]));
    mine.forEach((j) => counts[j.status]++);
    const due = mine.filter(isDue).length;
    const chip = (id, label, n, cls) => `<button class="chip ${state.filter === id ? 'on' : ''} ${cls || ''}" data-act="filter" data-f="${id}">${label}<b>${n}</b></button>`;
    let h = chip('all', 'All', mine.length);
    if (state.section === 'inbox') {
      const ready = mine.filter((j) => L.procState(j).proc === 'ready').length, att = mine.filter((j) => L.procState(j).proc === 'attention').length;
      h += chip('ready_review', 'Ready for review', ready) + chip('attention', 'Needs attention', att, att ? 'due' : '');
      const ag = mine.filter((j) => j.agent).length;
      if (ag || state.filter === 'agent') h += chip('agent', 'Found by Claude', ag);
      const la = mine.filter((j) => L.laneOf(j) === 'auto').length, ly = mine.filter((j) => L.laneOf(j) === 'you').length;
      h += chip('lane_auto', 'Auto-apply ready', la) + chip('lane_you', 'Needs you', ly);
    }
    if (state.section !== 'archive') h += L.STATUSES.filter((s) => (state.section === 'inbox' ? L.INBOX_STATUSES : L.TRACK_STATUSES).includes(s.id) && (counts[s.id] || state.filter === s.id)).map((s) => chip(s.id, s.label, counts[s.id])).join('');
    if (state.section === 'tracking') h += chip('followup', 'Follow-ups', due, due ? 'due' : '');
    el.chips.innerHTML = h;
    $('#viewSeg').hidden = state.section !== 'tracking';
    if (state.section === 'tracking' && !['list', 'board', 'table'].includes(state.view)) state.view = 'list';
    $$('#viewSeg button').forEach((b) => b.classList.toggle('on', b.dataset.view === state.view));
    el.summary.textContent = state.section === 'archive' ? 'Archived jobs are kept here. Nothing is ever deleted automatically.' : G.connected() ? (state.lastSync ? `Gmail synced ${rel(state.lastSync)} · ${G.email()}` : `Gmail connected · ${G.email()}`) : '';
    const active = !!(state.f.source || state.f.salary || state.f.from || state.f.to);
    $('#btnFilters').textContent = active ? 'Filters •' : 'Filters';
  }

  function renderBanner() {
    const due = state.jobs.filter((j) => !j.archived && isDue(j)).length;
    let h = '';
    if (due) h += `<div class="banner"><span>${due} follow-up${due === 1 ? '' : 's'} due</span><div class="btns"><button class="btn sm" data-act="goto-followups">View</button></div></div>`;
    if (!G.connected() && !state.bannerOff) h += `<div class="banner"><span>Connect Gmail to send applications and track replies automatically.</span><div class="btns"><button class="btn sm primary" data-act="settings-open">Connect</button><button class="icon-btn" data-act="banner-close" aria-label="Dismiss">${ico('x')}</button></div></div>`;
    el.banner.innerHTML = h;
  }

  function rowSub(j) {
    const parts = [j.priority === 'High' ? 'High priority' : '', coLabel(j), TYPE_SHORT[j.companyType], j.source];
    if (j.status === 'interview_scheduled' && j.interviewAt && !isNaN(new Date(j.interviewAt))) parts.push('Interview ' + new Date(j.interviewAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }));
    else parts.push(rel(j.updatedAt));
    const nx = j.nextAction ? ` · <span class="fu">Next: ${esc(j.nextAction)}${j.nextActionAt ? ' by ' + esc(dateOnly(j.nextActionAt)) : ''}</span>` : '';
    return parts.filter(Boolean).map(esc).join(' · ') + nx + (isDue(j) ? ' · <span class="fu">Follow up</span>' : '');
  }

  const procTag = (j) => { const p = L.procState(j).proc; return `<span class="tag proc-${p}">${{ ready: 'Ready for review', attention: 'Needs attention', processing: 'Processing', failed: 'Failed' }[p]}</span>`; };
  const LANE_LABEL = { auto: 'Auto-apply ready', you: 'Needs you' };
  const laneChip = (j) => { const l = L.laneOf(j); return l ? `<span class="ic-chip lane-${l}">${LANE_LABEL[l]}</span>` : ''; };
  function inboxCard(j, hero) {
    const ps = L.procState(j), lab = { ready: 'Ready for review', attention: 'Needs attention', processing: 'Processing', failed: 'Failed' }[ps.proc];
    const facts = [j.location, j.workMode, j.salary].filter(Boolean).join(' · ');
    return `<button class="icard ${hero ? 'hero' : ''} ${ps.proc} ${state.sel === j.id ? 'sel' : ''}" data-act="open" data-id="${j.id}">
      <span class="ic-tags"><span class="ic-chip">${lab}</span>${j.agent ? `<span class="ic-chip agent">Claude${j.agent.fit ? ' · ' + esc(j.agent.fit) + ' fit' : ''}</span>` : ''}${laneChip(j)}<span class="ic-chip soft">${esc(j.source || 'Saved')}</span><span class="ic-when">${esc(rel(j.createdAt))}</span></span>
      <span class="ic-title">${esc(j.role || 'Position not captured')}</span>
      <span class="ic-sub">${esc(coLabel(j))}${TYPE_SHORT[j.companyType] ? ' · ' + esc(TYPE_SHORT[j.companyType]) : ''}</span>
      <span class="ic-foot"><span>${esc(facts || (ps.issues[0] || ''))}</span><span>${j.email ? esc(j.email) : j.applyVia === 'portal' && j.link ? 'Apply on ' + esc(j.applyOn || j.source || 'site') : 'No email yet'}</span></span>
      <span class="ic-btn">${ps.proc === 'attention' ? 'Fix and review' : 'Review and apply'}</span></button>`;
  }
  const rowHtml = (j) => `<button class="row ${state.sel === j.id ? 'sel' : ''}" data-act="open" data-id="${j.id}">
    <span class="row-main"><span class="row-title">${esc(j.role || 'Position not captured')}</span><span class="row-sub">${rowSub(j)}</span>${state.section === 'tracking' ? stepperHtml(j) : ''}</span>${state.section === 'inbox' ? procTag(j) : state.section === 'archive' ? '<span class="tag">Archived</span>' : statusTag(j.status)}</button>`;

  function emptyHtml() {
    if (state.jobs.length && state.jobs.some((j) => L.section(j) === state.section)) return `<div class="empty"><h3>No matches</h3><p>Try a different filter or search.</p></div>`;
    if (state.jobs.length) return `<div class="empty"><h3>${state.section === 'inbox' ? 'Inbox is clear' : state.section === 'tracking' ? 'Nothing applied yet' : 'Archive is empty'}</h3><p>${state.section === 'inbox' ? 'Share a job post to Jobfolio from your phone and it will show up here.' : state.section === 'tracking' ? 'Jobs move here once you mark them as applied.' : 'Archived jobs are kept here. Nothing is deleted.'}</p></div>`;
    return `<div class="empty"><img src="logo.jpg" alt=""><h3>Your inbox is empty</h3>
      <p>Share a LinkedIn post, HR message or job link to Jobfolio from your phone's share menu, or paste one here. Everything is saved here until you decide.</p>
      <button class="btn primary" data-act="add-open">${ico('plus')}Add your first job</button></div>`;
  }

  function renderList() {
    if ((state.section === 'tracking' && state.view === 'table') || state.section === 'archive') {
      const jobs = visible();
      el.list.innerHTML = jobs.length ? tableHtml(jobs) : emptyHtml();
    } else if (state.view === 'board' && state.section === 'tracking') {
      const q = state.q.trim().toLowerCase();
      const base = visible();
      el.list.innerHTML = state.jobs.length
        ? `<div class="board">${L.STATUSES.filter((s) => L.TRACK_STATUSES.includes(s.id)).map((s) => {
          const items = base.filter((j) => j.status === s.id);
          return `<div class="col"><div class="col-head">${statusTag(s.id)}<span class="micro">${items.length}</span></div>
            ${items.map((j) => `<button class="card" data-act="open" data-id="${j.id}"><span class="row-title">${esc(j.role || 'Position not captured')}</span><span class="row-sub">${esc(coLabel(j))} · ${rel(j.updatedAt)}</span></button>`).join('') || '<div class="col-empty">None</div>'}</div>`;
        }).join('')}</div>` : emptyHtml();
      void q;
    } else {
      const jobs = visible();
      const firstReady = state.section === 'inbox' ? jobs.findIndex((x) => L.procState(x).proc === 'ready') : -1;
      el.list.innerHTML = jobs.length ? jobs.map((x, n) => (state.section === 'inbox' ? inboxCard(x, n % 2 === 0) : rowHtml(x))).join('') : emptyHtml();
    }
    el.layout.classList.toggle('board', (state.section === 'tracking' && state.view !== 'list') || state.section === 'archive');
    el.layout.classList.toggle('has-sel', !!cur());
  }

  // provenance label: where each value came from
  function prov(j, k) {
    const v = String(j[k] || '').trim();
    if (!v || (k === 'companyType' && v === 'unknown')) return '<span class="prov nd">NOT DISCLOSED</span>';
    if (j.src && j.src[k] === 'email') return '<span class="prov">FROM EMAIL</span>';
    return j.src && j.src[k] === 'manual' ? '<span class="prov you">ENTERED BY YOU</span>' : '<span class="prov">FROM POSTING</span>';
  }

  function fieldHtml(j, f) {
    const v = j[f.k] || '';
    let control;
    if (f.type === 'select') control = `<select data-field="${f.k}">${f.opts.map(([val, lab]) => `<option value="${esc(val)}" ${v === val ? 'selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
    else if (f.type === 'textarea') control = `<textarea data-field="${f.k}" rows="${f.rows || 3}" placeholder="Not disclosed">${esc(v)}</textarea>`;
    else control = `<input data-field="${f.k}" ${f.input ? `type="${f.input}"` : ''} value="${esc(v)}" placeholder="${esc(f.ph || 'Not disclosed')}">`;
    return `<label class="${f.full ? 'full' : ''}"><span class="lbl"><span>${f.l}</span><span data-prov="${f.k}">${prov(j, f.k)}</span></span>${control}</label>`;
  }

  function calLink(title, startLocal, hours) {
    const d = new Date(startLocal);
    if (isNaN(d)) return '';
    const f = (x) => x.toISOString().replace(/[-:]|\.\d{3}/g, '');
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${f(d)}/${f(new Date(d.getTime() + hours * 3600000))}`;
  }
  function calAllDay(title, dateStr) {
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${dateStr.replace(/-/g, '')}/${L.addDays(dateStr, 1).replace(/-/g, '')}`;
  }

  function reviewHtml(j) {
    const gc = G.connected();
    const rname = resumeLabel(j);
    const defName = state.profile.resume ? state.profile.resume.name : '';
    const custom = j.resumeCustom;
    const canApply = !j.archived && ['new', 'interested', 'ready', 'on_hold'].includes(j.status);
    const attHtml = (j.attachments || []).length ? `<div class="sect"><h4>Shared files</h4>${j.attachments.map((a) => `<div class="att"><span class="grow">${esc(a.name)}</span><button class="btn sm" data-act="open-att" data-aid="${a.id}">Open</button></div>`).join('')}<p class="legend">Original files are kept. ${j.attachments.some((a) => !a.read) ? 'Text is read from them in the background when the server has an AI key.' : 'Text was read from them.'}</p></div>` : '';
    const planHtml = canApply ? `<div class="sect"><h4>Apply plan</h4><div class="form-grid">
      <label><span class="lbl"><span>Who applies</span></span><select data-field="lane"><option value="you" ${j.lane !== 'auto' ? 'selected' : ''}>Needs you</option><option value="auto" ${j.lane === 'auto' ? 'selected' : ''}>Claude can auto-apply at your PC</option></select></label>
      <label><span class="lbl"><span>Apply by</span></span><input type="date" data-field="deadline" value="${esc(String(j.deadline || '').slice(0, 10))}"></label>
      <label><span class="lbl"><span>Early-bird by</span></span><input type="date" data-field="earlyBird" value="${esc(String(j.earlyBird || '').slice(0, 10))}"></label>
    </div><p class="legend">Auto-apply is for simple quick-apply forms. Claude submits them from your own Chrome when you are at your PC or on Remote Control. Anything with a sign-in, extra details, a declaration or terms needs you. The Job Tracker widget reminds you before these dates.</p></div>` : '';
    return `
    ${attHtml}
    ${planHtml}
    <div class="sect"><h4>Opportunity</h4>
      <div class="form-grid">${FIELDS.map((f) => fieldHtml(j, f)).join('')}</div>
      <p class="legend">Details come only from the post text you gave me or from you. Nothing is guessed or looked up, and anything missing stays "Not disclosed".</p>
    </div>
    <div class="sect"><h4>Resume</h4>
      <div class="res-opt"><input type="radio" id="rm-default" name="resmode" value="default" data-ctl="resmode" ${j.resumeMode !== 'custom' ? 'checked' : ''}>
        <label class="grow" for="rm-default">Default resume<small>${defName ? esc(defName) : 'None uploaded yet'}</small></label>
        <button class="btn sm" data-act="settings-open">Manage</button></div>
      <div class="res-opt"><input type="radio" id="rm-custom" name="resmode" value="custom" data-ctl="resmode" ${j.resumeMode === 'custom' ? 'checked' : ''} ${custom ? '' : 'disabled'}>
        <label class="grow" for="rm-custom">This job only<small>${custom ? esc(custom.name) : 'Upload a different resume for this application'}</small></label>
        <label class="btn sm">${custom ? 'Replace' : 'Upload'}<input type="file" accept=".pdf,.doc,.docx" data-ctl="jobresume" hidden></label></div>
      ${j.resumeUsed ? `<p class="legend">Resume used for this application: ${esc(j.resumeUsed.name || 'not recorded')}</p>` : ''}
    </div>
    <div class="sect"><h4>${j.draftKind === 'followup' ? 'Follow-up email' : 'Email'}</h4>
      <div class="to-line"><span class="micro">To</span><span id="toLine">${j.email ? esc(j.email) : '<span class="missing">Recruiter email not available. Add it above.</span>'}</span></div>
      <input class="subject" data-field="subject" value="${esc(j.subject)}" placeholder="Subject">
      <textarea class="draft" data-field="body" rows="14">${esc(j.body)}</textarea>
      <div class="draft-tools">
        <div class="seg"><button data-act="style" data-style="concise" class="${state.style === 'concise' ? 'on' : ''}">Concise</button><button data-act="style" data-style="standard" class="${state.style === 'standard' ? 'on' : ''}">Standard</button></div>
        <div>
          ${j.draftKind === 'followup' ? `<button class="btn ghost sm" data-act="regen">Original draft</button>` : `<button class="btn ghost sm" data-act="regen">${ico('refresh')}Regenerate</button>`}
          ${AIx.enabled() ? `<button class="btn sm" data-act="ai-draft">Write with AI</button>` : ''}
        </div>
      </div>
      ${gc ? `<label class="check"><input type="checkbox" data-ui="attach" ${state.attach ? 'checked' : ''}>Attach ${rname ? esc(rname) : 'resume (none saved)'}</label>` : ''}
      <div class="send-bar">
        ${gc ? `<button class="btn primary" data-act="gmail-send">Send via Gmail</button>` : ''}
        <button class="btn" data-act="copy-draft">${ico('copy')}Copy</button>
        <button class="btn" data-act="share-resume">${ico('share')}Share with resume</button>
        <button class="btn ${gc ? '' : 'primary'}" data-act="send-mail">${ico('mail')}Open in mail</button>
      </div>
      ${canApply ? `<button class="link-btn" data-act="mark-applied">I've sent it. Mark as applied</button>` : ''}
    </div>`;
  }

  function matchHtml(j) {
    const m = j.match;
    let body;
    if (m) {
      body = `<div class="big-score">${m.score === null ? '–' : m.score + '%'}</div>
        <div class="micro" style="margin-top:6px">${esc(m.label || '')}</div>
        ${m.score === null ? '' : `<div class="meter"><i style="width:${m.score}%"></i></div>`}
        ${m.summary ? `<p>${esc(m.summary)}</p>` : ''}
        ${m.matched.length ? `<div class="micro">Matched</div><div class="pills">${m.matched.map((s) => `<span class="pillx">${esc(s)}</span>`).join('')}</div>` : ''}
        ${m.missing.length ? `<div class="micro">Missing or less relevant</div><div class="pills">${m.missing.map((s) => `<span class="pillx miss">${esc(s)}</span>`).join('')}</div>` : ''}
        ${m.suggestions.length ? `<div class="micro">Suggestions</div><ul class="list-plain" style="margin-top:8px">${m.suggestions.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}
        <p class="legend">${m.by === 'ai' ? 'Assessed by Claude' : 'Keyword comparison, not a judgment of your fit'} · ${esc(m.resume || 'skills list')} · ${rel(m.at)}</p>`;
    } else {
      body = `<p class="hint">Compare the skills in this posting with your resume.${j.skills ? '' : ' No skills were captured yet. Add them in the Review tab first.'}</p>`;
    }
    return `<div class="sect"><h4>Resume match</h4>${body}
      <button class="btn" data-act="run-match" ${j.skills ? '' : 'disabled'}>${m ? 'Run again' : 'Run match'}${AIx.enabled() ? ' (AI)' : ''}</button></div>`;
  }

  function snapshotHtml(j) {
    const caps = j.snapshot.captures;
    return `<div class="sect"><h4>Saved copy of the posting</h4>
      <p class="hint">A permanent copy of the text as it was when you saved it. It stays here even if the post is removed from LinkedIn.</p>
      ${j.link ? `<p class="legend" style="margin-top:0">Original: <a href="${esc(j.link)}" target="_blank" rel="noopener" style="color:var(--text)">${esc(j.link)}</a></p>` : ''}
      ${caps.map((c, i) => `<div><div class="snap-head"><span class="micro">${esc(c.via)} · ${esc(stamp(c.at))}</span><button class="link-btn" style="padding:0" data-act="copy-snap" data-i="${i}">Copy</button></div><div class="snap">${esc(c.text)}</div></div>`).join('') || '<p class="hint">Nothing saved.</p>'}
      <button class="btn" data-act="fill-open">Add post text</button></div>`;
  }

  function timelineHtml(j) {
    const items = j.history.slice().sort((a, b) => a.at - b.at);
    const labelOf = (h) => (h.t === 'status' ? 'Status: ' + (SMAP[h.label] || SMAP[h.s] || h.label) : h.label);
    return `<div class="sect"><h4>Timeline</h4>
      <ul class="timeline">${items.map((h) => `<li>${h.t === 'status' ? `<i class="dot d-${esc(h.s || h.label)}"></i>` : '<i class="ev"></i>'}<b>${esc(labelOf(h))}</b><small>${esc(stamp(h.at))}${h.note ? ' · ' + esc(h.note) : ''}</small></li>`).join('')}</ul>
      <div class="add-note">
        <select id="noteKind">${['Note', 'Call', 'Email', 'WhatsApp', 'Meeting'].map((k) => `<option ${state.noteKind === k ? 'selected' : ''}>${k}</option>`).join('')}</select>
        <input id="noteText" placeholder="Log a conversation or update">
        <button class="btn" data-act="add-note">Add</button>
      </div></div>
      <div class="sect"><h4>Notes</h4><textarea data-field="notes" rows="3" placeholder="Private notes">${esc(j.notes)}</textarea></div>`;
  }


  const PRIORITY = ['', 'High', 'Medium', 'Low'];
  const APPLIED_VIA = ['', 'Email to recruiter', 'Company website', 'LinkedIn', 'Naukri', 'Indeed', 'Referral', 'Recruiter / agency', 'Other'];
  const ROUND_KINDS = ['HR screening', 'Technical 1', 'Technical 2', 'Managerial', 'Assignment', 'Final / Director', 'Other'];
  const ROUND_MODES = ['Phone', 'Video call', 'On-site'];
  const ROUND_RESULTS = ['Pending', 'Cleared', 'Not cleared'];
  const OFFER_DECISIONS = ['', 'Awaiting offer', 'Negotiating', 'Accepted', 'Declined'];
  const optHtml = (list, val) => list.map((o) => `<option value="${esc(o)}" ${o === (val || '') ? 'selected' : ''}>${o || 'Not set'}</option>`).join('');
  const fld = (label, key, j, type, extra) => `<label>${label}<input ${type ? `type="${type}"` : ''} data-field="${key}" value="${esc(j[key] || '')}" ${extra || ''}></label>`;
  const sel = (label, key, j, list) => `<label>${label}<select data-field="${key}">${optHtml(list, j[key])}</select></label>`;

  function trackHtml(j) {
    const rounds = j.rounds || [], contacts = j.contacts || [];
    const rHtml = rounds.map((r, i) => `<div class="round"><div class="round-h"><b>Round ${i + 1}</b><button class="btn sm ghost" data-act="del-round" data-i="${i}">Remove</button></div>
      <div class="form-grid">
        <label>Type<select data-rnd="${i}:kind">${optHtml(ROUND_KINDS, r.kind)}</select></label>
        <label>Result<select data-rnd="${i}:result">${optHtml(ROUND_RESULTS, r.result)}</select></label>
        <label>Date and time<input type="datetime-local" data-rnd="${i}:at" value="${esc(r.at || '')}"></label>
        <label>Mode<select data-rnd="${i}:mode">${optHtml(ROUND_MODES, r.mode)}</select></label>
        <label>Interviewer<input data-rnd="${i}:who" value="${esc(r.who || '')}" placeholder="Name"></label>
        <label>Link or location<input data-rnd="${i}:where" value="${esc(r.where || '')}" placeholder="Meeting link or address"></label>
        <label class="full">Notes and feedback<textarea rows="2" data-rnd="${i}:notes" placeholder="Questions asked, what to prepare">${esc(r.notes || '')}</textarea></label>
      </div></div>`).join('');
    const cHtml = contacts.map((c, i) => `<div class="round"><div class="round-h"><b>${esc(c.name || 'Contact ' + (i + 1))}</b><button class="btn sm ghost" data-act="del-contact" data-i="${i}">Remove</button></div>
      <div class="form-grid">
        <label>Name<input data-ctc="${i}:name" value="${esc(c.name || '')}"></label>
        <label>Role<input data-ctc="${i}:role" value="${esc(c.role || '')}" placeholder="Recruiter, hiring manager, referrer"></label>
        <label>Email<input data-ctc="${i}:email" value="${esc(c.email || '')}"></label>
        <label>Phone<input data-ctc="${i}:phone" value="${esc(c.phone || '')}"></label>
      </div></div>`).join('');
    return `<div class="sect"><h4>Application</h4><div class="form-grid">
        ${sel('Priority', 'priority', j, PRIORITY)}${sel('Applied through', 'appliedVia', j, APPLIED_VIA)}
        ${fld('Expected salary', 'expectedCtc', j, '', 'placeholder="e.g. 18 LPA"')}${fld('Application deadline', 'deadline', j, 'date')}
        ${fld('Referred by', 'referrer', j, '', 'placeholder="Name of the person"')}${fld('Job ID or reference', 'jobRef', j)}
      </div></div>
      <div class="sect"><h4>Next step</h4><div class="form-grid">
        ${fld('What to do next', 'nextAction', j, '', 'placeholder="e.g. Call HR, send portfolio"')}${fld('By when', 'nextActionAt', j, 'date')}
      </div></div>
      <div class="sect"><h4>Interview rounds</h4>${rHtml || '<p class="hint">No rounds yet. Add each round as it is scheduled.</p>'}
        <button class="btn" data-act="add-round">Add round</button></div>
      <div class="sect"><h4>Offer</h4><div class="form-grid">
        ${sel('Decision', 'offerDecision', j, OFFER_DECISIONS)}${fld('Offered salary', 'offerCtc', j, '', 'placeholder="e.g. 20 LPA"')}
        ${fld('Offer date', 'offerDate', j, 'date')}${fld('Joining date', 'joiningDate', j, 'date')}
        ${fld('Notice period to serve', 'noticeServe', j, '', 'placeholder="e.g. 60 days"')}${fld('Offer deadline', 'offerDeadline', j, 'date')}
      </div></div>
      <div class="sect"><h4>People</h4>${cHtml || '<p class="hint">Keep the recruiter, hiring manager or referrer here.</p>'}
        <button class="btn" data-act="add-contact">Add contact</button></div>`;
  }

  function panelTabHtml(j) {
    return { review: reviewHtml, track: trackHtml, match: matchHtml, snapshot: snapshotHtml, timeline: timelineHtml }[state.tab](j);
  }

  function inboxNotice(j, onlyLink) {
    const ps = L.procState(j);
    const quick = `<div class="btns"><button class="btn sm" data-act="set-status" data-s="interested">Interested</button><button class="btn sm" data-act="set-status" data-s="ready">Ready to apply</button><button class="btn sm" data-act="set-status" data-s="on_hold">On hold</button><button class="btn sm" data-act="set-status" data-s="not_interested">Not interested</button></div>`;
    const head = ps.proc === 'ready' ? '<b>Ready for review.</b> Check the details and the email, then apply when you choose.' : `<b>Needs attention</b><ul class="issues">${ps.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
    return `${agentHtml(j)}<div class="notice col">${head}${onlyLink ? '<button class="btn sm primary" data-act="fill-open">Add post text</button>' : ''}${quick}</div>`;
  }

  // What Claude found for this job, what is still needed from you, and the answers to paste into the form.
  function agentHtml(j) {
    const a = j.agent;
    if (!a) return '';
    const li = (xs) => (xs || []).filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join('');
    const answers = (a.answers || []).map((q) => `<div class="qa"><b>${esc(q.q)}</b><span>${esc(q.a)}</span></div>`).join('');
    return `<div class="agent-card">
      <div class="agent-h"><span class="ic-chip agent">Claude</span>${a.fit ? `<b>${esc(a.fit)} fit</b>` : ''}<small>${esc(a.state === 'blocked' ? 'Not applied yet' : a.state || '')}${a.at ? ' · ' + esc(rel(a.at)) : ''}</small></div>
      ${a.why ? `<p>${esc(a.why)}</p>` : ''}
      ${a.gaps && a.gaps.length ? `<div class="micro">Gaps to be ready for</div><ul class="issues">${li(a.gaps)}</ul>` : ''}
      ${a.blocked ? `<div class="micro">Why Claude could not apply</div><p>${esc(a.blocked)}</p>` : ''}
      ${a.todo && a.todo.length ? `<div class="micro">What you need to do</div><ol class="issues">${li(a.todo)}</ol>` : ''}
      ${answers ? `<details><summary>Screening answers (${a.answers.length})</summary>${answers}</details>` : ''}
      <div class="btns">${j.link ? `<a class="btn sm primary" href="${esc(j.link)}" target="_blank" rel="noopener">Open and apply${j.applyOn ? ' on ' + esc(j.applyOn) : ''}</a>` : ''}<button class="btn sm" data-act="agent-applied">I applied</button></div>
    </div>`;
  }

  function renderPanel() {
    const j = cur();
    if (!j) { el.panel.innerHTML = `<div class="panel-empty"><div><p>Select a job to review its details, draft and timeline.</p></div></div>`; return; }
    const due = isDue(j);
    const onlyLink = !j.email && j.snapshot.captures.every((c) => c.text.replace(/https?:\/\/\S+/g, '').trim().length < 40);
    const fuCal = j.followUpAt ? calAllDay('Follow up: ' + (j.role || 'job') + ' · ' + coLabel(j), j.followUpAt) : '';
    const intCal = j.interviewAt ? calLink('Interview: ' + (j.role || 'job') + ' · ' + coLabel(j), j.interviewAt, 1) : '';
    el.panel.innerHTML = `<div class="panel-inner">
      <div class="ph">
        <button class="icon-btn back" data-act="close" aria-label="Back">${ico('back', 18)}</button>
        <div class="ph-titles"><h2 class="ph-role" id="phRole">${esc(j.role || 'Position not captured')}</h2><div class="ph-sub" id="phSub">${esc(coLabel(j))}${TYPE_SHORT[j.companyType] ? ' · ' + esc(TYPE_LABEL[j.companyType]) : ''}</div></div>
        <button class="btn sm" data-act="${j.archived ? 'unarchive' : 'archive'}">${j.archived ? 'Restore' : 'Archive'}</button>
        <button class="icon-btn" data-act="delete" aria-label="Delete job">${ico('trash', 18)}</button>
      </div>
      <div class="ctrl-row">
        <label>Status<select data-ctl="status">${L.STATUSES.filter((s) => s.id === j.status || (L.section(j) === 'inbox' ? L.INBOX_STATUSES.concat('applied') : L.TRACK_STATUSES).includes(s.id)).map((s) => `<option value="${s.id}" ${j.status === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}</select></label>
        <label>Follow-up date<div class="with-btn"><input type="date" data-ctl="followUp" value="${esc(j.followUpAt || '')}"><button class="btn sm" data-act="fu-add" data-n="7" title="In 7 days">+7d</button>${fuCal ? `<a class="btn sm" href="${esc(fuCal)}" target="_blank" rel="noopener" aria-label="Add to calendar">${ico('cal')}</a>` : ''}</div></label>
        ${j.status === 'interview_scheduled' ? `<label>Interview<div class="with-btn"><input type="datetime-local" data-field="interviewAt" value="${esc(j.interviewAt || '')}">${intCal ? `<a class="btn sm" href="${esc(intCal)}" target="_blank" rel="noopener" aria-label="Add to calendar">${ico('cal')}</a>` : ''}</div></label>` : ''}
      </div>
      ${due ? `<div class="notice"><span>Follow-up due. No reply${j.followUpAt ? ' by ' + esc(dateOnly(j.followUpAt)) : ' after 5 days'}.</span><button class="btn sm primary" data-act="followup">${AIx.enabled() ? 'Draft with AI' : 'Draft follow-up'}</button></div>` : ''}
      ${L.section(j) === 'inbox' ? inboxNotice(j, onlyLink) : ''}
      ${j.lastEmail ? `<div class="mail-card"><div class="micro">Latest reply · ${esc(rel(j.lastEmail.at))}</div><div class="subj">${esc(j.lastEmail.subject || '(no subject)')}</div><div class="snip">${esc(j.lastEmail.snippet)}</div><a class="link-btn" href="https://mail.google.com/mail/u/0/#all/${esc(j.lastEmail.threadId)}" target="_blank" rel="noopener">Open in Gmail</a></div>` : ''}
      <div class="tabs">${[['review', 'Review'], ['track', 'Track'], ['match', 'Match'], ['snapshot', 'Snapshot'], ['timeline', 'Timeline']].map(([id, l]) => `<button class="tab ${state.tab === id ? 'on' : ''}" data-act="tab" data-tab="${id}">${l}</button>`).join('')}</div>
      <div id="tabBody">${panelTabHtml(j)}</div>
    </div>`;
  }

  function render() { renderMetrics(); renderChips(); renderBanner(); renderList(); renderPanel(); renderNav(); renderPages(); }

  // ---------- actions ----------
  function openJob(id) { state.sel = id; state.tab = 'review'; renderList(); renderPanel(); el.panel.scrollTop = 0; }
  function closeJob() { state.sel = null; renderList(); }

  function setDraft(j, d, kind) {
    j.subject = d.subject; j.body = d.body; j.draftKind = kind || 'application'; j.edited = false; j.updatedAt = Date.now();
    saveJobs(); renderPanel();
  }

  function regen() {
    const j = cur(); if (!j) return;
    const prev = { subject: j.subject, body: j.body, kind: j.draftKind, edited: j.edited };
    setDraft(j, buildRuleDraft(j), 'application');
    toast('Draft regenerated', 'Undo', () => { j.subject = prev.subject; j.body = prev.body; j.draftKind = prev.kind; j.edited = prev.edited; saveJobs(); renderPanel(); });
  }

  async function withBusy(btn, label, fn) {
    const old = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.textContent = label; }
    try { return await fn(); } finally { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } }
  }

  async function aiDraft(j, btn) {
    const rec = await getResumeFor(j);
    await withBusy(btn, 'Writing…', async () => {
      try {
        const d = await AIx.draft(j, state.profile, rec && rec.text, state.style);
        const prev = { subject: j.subject, body: j.body };
        setDraft(j, d, 'application');
        toast('Draft written by Claude', 'Undo', () => { j.subject = prev.subject; j.body = prev.body; saveJobs(); renderPanel(); });
      } catch (e) { toast(errText(e)); }
    });
  }

  function commsContext(j) {
    const lines = [];
    if (j.lastEmail) lines.push(`Reply received ${stamp(j.lastEmail.at)}: "${j.lastEmail.subject}". ${j.lastEmail.snippet}`);
    j.history.filter((h) => h.t === 'note').slice(-4).forEach((h) => lines.push(`${h.label} on ${stamp(h.at)}: ${h.note}`));
    return lines.join('\n');
  }

  async function followup(j, btn) {
    await withBusy(btn, 'Drafting…', async () => {
      let d;
      if (AIx.enabled()) { try { d = await AIx.followup(j, state.profile, commsContext(j)); } catch (e) { toast('AI unavailable, used the template: ' + errText(e)); } }
      if (!d) d = L.buildFollowup(j, state.profile);
      state.tab = 'review';
      const prev = { subject: j.subject, body: j.body, kind: j.draftKind };
      setDraft(j, d, 'followup');
      toast('Follow-up drafted', 'Undo', () => { j.subject = prev.subject; j.body = prev.body; j.draftKind = prev.kind; saveJobs(); renderPanel(); });
    });
  }

  function afterSend(j) {
    if (j.status === 'interested') setStatus(j, 'drafted', 'Draft copied or opened');
    if (['interested', 'drafted'].includes(j.status) && j.draftKind !== 'followup') toast('Sent it?', 'Mark applied', () => setStatus(j, 'applied', 'Marked as applied'));
    if (j.draftKind === 'followup') toast('Follow-up sent?', 'Mark sent', () => markFollowedUp(j));
  }

  function markFollowedUp(j) {
    j.followedUpAt = Date.now(); j.followUpAt = L.addDays(L.todayStr(), 7); j.draftKind = 'application'; j.updatedAt = Date.now();
    log(j, 'event', 'Follow-up sent', `Next reminder ${dateOnly(j.followUpAt)}`);
    saveJobs(); render();
  }

  async function shareWithResume(j) {
    const rec = await getResumeFor(j);
    if (!rec) { toast('Add your resume in Settings first'); return; }
    const file = new File([rec.blob], rec.name, { type: rec.type || 'application/pdf' });
    if (!(navigator.canShare && navigator.canShare({ files: [file] }))) { toast('File sharing is not supported here. Use Open in mail.'); return; }
    if (j.email) await copyText(j.email);
    try {
      await navigator.share({ files: [file], title: j.subject, text: j.body });
      toast(j.email ? 'Recruiter email is copied. Paste it in To.' : 'Add the recipient in To.');
      afterSend(j);
    } catch (e) { if (e && e.name !== 'AbortError') toast('Could not open the share sheet'); }
  }

  async function gmailSend(j, btn) {
    if (!j.email) { toast('Recruiter email is not available. Add it first.'); return; }
    if (!btn.classList.contains('armed')) {
      btn.classList.add('armed'); btn.textContent = 'Tap again to send';
      setTimeout(() => { if (btn.isConnected) { btn.classList.remove('armed'); btn.textContent = 'Send via Gmail'; } }, 3500);
      return;
    }
    btn.disabled = true; btn.textContent = 'Sending…';
    try {
      let rec = null;
      if (state.attach) {
        rec = await getResumeFor(j);
        if (!rec) { toast('No resume saved. Upload one or untick Attach.'); return; }
      }
      const follow = j.draftKind === 'followup';
      const res = await G.send({ to: j.email, subject: j.subject, body: j.body, attachment: rec && { name: rec.name, type: rec.type, blob: rec.blob }, threadId: follow ? j.threadId : undefined, replyToMsgId: follow ? j.msgId : undefined });
      const now = Date.now();
      if (follow) {
        j.followedUpAt = now; j.followUpAt = L.addDays(L.todayStr(), 7); j.draftKind = 'application';
        log(j, 'event', 'Follow-up sent via Gmail', `to ${j.email}`, now);
      } else {
        j.sentAt = now; j.threadId = res.threadId; j.msgId = res.id;
        j.resumeUsed = { name: rec ? rec.name : 'No attachment', mode: rec ? rec.mode : '' };
        log(j, 'event', 'Application sent via Gmail', `to ${j.email}${rec ? ' · ' + rec.name : ''}`, now);
        if (j.status !== 'applied') { saveJobs(); setStatus(j, 'applied', 'Sent via Gmail'); }
      }
      j.updatedAt = now; saveJobs(); render();
      toast('Sent to ' + j.email);
    } catch (e) { toast(errText(e)); } finally { if (btn.isConnected) { btn.disabled = false; btn.classList.remove('armed'); btn.textContent = 'Send via Gmail'; } }
  }

  // ---------- Gmail sync ----------
  let syncing = false;
  const setSyncUi = (on) => { $('#btnSync').classList.toggle('spin', on); $('#syncLabel').textContent = on ? 'Syncing' : 'Sync'; };

  // ---------- inbox scan: pick up job mail from any portal and tag where it came from ----------
  const KEY_MAILSEEN = 'jobtrack.mailseen.v1';
  const mailSeen = new Set(load(KEY_MAILSEEN, []));
  const MAIL_LABEL = { applied: 'Application confirmed', viewed: 'Employer viewed your application', interview: 'Interview mail', offer: 'Offer mail', rejected: 'Rejection mail' };
  function applyMail(m) {
    const parsed = L.parseMailJob(m.from, m.subject, m.text || m.snippet);
    const note = `"${trunc(m.subject || '(no subject)', 60)}" from ${trunc(m.from, 40)}`;
    let j = L.matchMailJob(state.jobs, m, parsed);
    if (j) {
      j.seen = (j.seen || []).concat(m.id).slice(-200);
      if (m.threadId && !j.threadId) j.threadId = m.threadId;
      if ((!j.source || j.source === 'Other') && m.source !== 'Other') j.source = m.source;
      if (m.kind !== 'applied') j.lastEmail = { id: m.id, threadId: m.threadId, from: m.from, subject: m.subject, snippet: m.snippet, at: m.at, detected: m.status };
      log(j, 'email', `${MAIL_LABEL[m.kind] || 'Email'} (${m.source})`, note, m.at);
      if (m.kind === 'applied' && !L.isSubmitted(j)) { j.appliedAt = m.at; setStatus(j, 'applied', `Detected from email (${m.source})`, m.at); return 'updated'; }
      const next = m.status ? L.nextStatus(j.status, m.status) : j.status;
      if (next !== j.status) { setStatus(j, next, `Detected from email (${m.source})`, m.at); return 'updated'; }
      j.updatedAt = Math.max(j.updatedAt || 0, m.at);
      return 'updated';
    }
    if (m.kind === 'viewed' || !m.status || (!parsed.company && !parsed.role)) return 'skipped';
    j = normalizeJob({ id: 'gm_' + m.id, createdAt: m.at, updatedAt: m.at, status: 'new', history: [], src: {}, source: m.source, company: parsed.company, role: parsed.role, threadId: m.threadId || '', seen: [m.id],
      snapshot: { captures: [{ text: `${m.subject}\n${m.snippet}`, at: m.at, via: 'gmail' }] } });
    if (parsed.company) j.src.company = 'email'; if (parsed.role) j.src.role = 'email';
    if (parsed.company && /^(Company website)$/.test(m.source)) j.companyType = 'direct';
    log(j, 'event', 'Discovered', `Found in your email (${m.source})`, m.at);
    log(j, 'email', `${MAIL_LABEL[m.kind] || 'Email'} (${m.source})`, note, m.at);
    state.jobs.unshift(j);
    if (m.kind !== 'applied') j.lastEmail = { id: m.id, threadId: m.threadId, from: m.from, subject: m.subject, snippet: m.snippet, at: m.at, detected: m.status };
    j.appliedAt = m.at; setStatus(j, m.status, `Detected from email (${m.source})`, m.at);
    return 'added';
  }
  async function scanMail(manual) {
    if (state.mailScan === false) return { added: 0, updated: 0, source: '' };
    const since = state.lastScan ? state.lastScan - DAY : Date.now() - 30 * DAY;
    const skip = new Set(mailSeen);
    state.jobs.forEach((j) => { (j.seen || []).forEach((i) => skip.add(i)); if (String(j.id).startsWith('gm_')) skip.add(String(j.id).slice(3)); });
    const { messages, looked } = await G.scan(since, skip, manual);
    let added = 0, updated = 0; const by = {};
    for (const m of messages) {
      const r = applyMail(m);
      if (r === 'added') { added++; by[m.source] = (by[m.source] || 0) + 1; } else if (r === 'updated') { updated++; by[m.source] = (by[m.source] || 0) + 1; }
    }
    looked.forEach((i) => mailSeen.add(i));
    save(KEY_MAILSEEN, [...mailSeen].slice(-4000));
    state.lastScan = Date.now(); saveUi(); saveJobs();
    return { added, updated, by };
  }

  async function runSync(manual) {
    if (syncing) return;
    if (!G.connected()) { if (manual) { fillSettings(); $('#dlgSettings').showModal(); toast('Connect Gmail first'); } return; }
    syncing = true; setSyncUi(true);
    try {
      const eligible = state.jobs.filter((j) => ['applied', 'hr_contacted', 'interview_scheduled', 'interview_completed', 'on_hold'].includes(j.status) && (j.email || j.threadId));
      const out = await G.sync(eligible, manual);
      let updates = 0, mails = 0, first = '';
      for (const r of out) {
        const j = state.jobs.find((x) => x.id === r.id); if (!j) continue;
        j.seen = (j.seen || []).concat(r.seen).slice(-200);
        for (const m of r.messages) {
          mails++;
          const det = L.classifyEmail(m.subject, m.text || m.snippet);
          j.lastEmail = { id: m.id, threadId: m.threadId, from: m.from, subject: m.subject, snippet: m.snippet, at: m.at, detected: det.status };
          log(j, 'email', 'Reply received', `"${trunc(m.subject || '(no subject)', 60)}" from ${trunc(m.from, 40)}`, m.at);
          const next = L.nextStatus(j.status, det.status);
          if (next !== j.status) { updates++; if (!first) first = `${coLabel(j)}: ${SMAP[next]}`; setStatus(j, next, 'Detected from email', m.at); }
          j.updatedAt = Math.max(j.updatedAt, m.at);
        }
      }
      let sc = { added: 0, updated: 0, by: {} };
      try { sc = await scanMail(manual); } catch (e) { /* the reply check above already surfaces an expired sign-in */ }
      state.lastSync = Date.now(); saveUi(); saveJobs(); render();
      if (sc.added || sc.updated) { const src = Object.entries(sc.by).map(([k, n]) => `${n} from ${k}`).join(', '); toast(`${sc.added ? sc.added + ' new job' + (sc.added === 1 ? '' : 's') + ' found in email' : ''}${sc.added && sc.updated ? ', ' : ''}${sc.updated ? sc.updated + ' updated' : ''} (${src})`); return; }
      if (manual || mails) toast(mails ? `${mails} new repl${mails === 1 ? 'y' : 'ies'}${updates ? ` · ${first}${updates > 1 ? ` +${updates - 1} more` : ''}` : ''}` : 'Inbox checked. No new replies.');
    } catch (e) { if (manual || e.message !== 'expired') toast(errText(e)); else renderChips(); } finally { syncing = false; setSyncUi(false); }
  }

  // ---------- settings ----------
  function fillAi() {
    const P = AIx.PROVIDERS, cur = AIx.provider();
    $('#aiProv').innerHTML = Object.keys(P).map((k) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${P[k].label}</option>`).join('');
    $('#aiKey').value = AIx.key() ? '••••••••••••' : '';
    $('#aiKeyLbl').textContent = (cur === 'custom' ? 'API key (optional for local servers)' : 'API key');
    $('#aiBaseRow').hidden = cur !== 'custom'; $('#aiBase').value = AIx.customBase();
    $('#aiModel').value = AIx.model();
    $('#aiModels').innerHTML = P[cur].models.map(([v, l]) => `<option value="${v}">${l}</option>`).join('');
    $('#aiHint').textContent = P[cur].hint + '.';
  }
  function fillSettings() {
    $$('[data-pf]').forEach((i) => { i.value = state.profile[i.dataset.pf] || ''; });
    const bm = $('#bmk'); if (bm) bm.value = bookmarklet();
    const r = state.profile.resume;
    $('#resumeName').textContent = r ? r.name : 'No resume added';
    const where = C.signedIn() ? 'synced to your other devices' : 'stored on this device only';
    $('#resumeHint').textContent = r ? `${Math.round(r.size / 1024)} KB · ${r.hasText ? 'text read for resume matching' : 'text could not be read, matching uses your skills list'} · ${where}` : `Used for every application unless you choose another for a job. ${where[0].toUpperCase() + where.slice(1)}.`;
    $('#resumeRemove').hidden = !r;
    $('#gClientId').value = G.clientId();
    $('#gStatus').textContent = G.connected() ? `Connected as ${G.email()}. Replies are checked when the app opens and every 10 minutes while it is open.` : 'Not connected. Drafts open in your mail app instead.';
    $('#gConnect').textContent = G.connected() ? 'Reconnect' : 'Connect Gmail';
    $('#gDisconnect').hidden = !G.connected();
    fillAi(); $('#mailScanOn').checked = state.mailScan !== false;
    $('#installBox').hidden = !installEvt;
    if (jobsSync) fillAccount();
    applyTheme();
  }

  function renderFilters() {
    $('#fSource').innerHTML = '<option value="">All sources</option>' + L.SOURCES.map((s) => `<option ${state.f.source === s ? 'selected' : ''}>${s}</option>`).join('');
    $('#fSalary').value = state.f.salary; $('#fFrom').value = state.f.from; $('#fTo').value = state.f.to;
  }

  // ---------- events ----------
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-act]');
    if (!t) return;
    const act = t.dataset.act;
    const j = cur();
    switch (act) {
      case 'add-open': state.fillFor = null; $('#addTitle').textContent = 'Add a job'; $('#addHint').textContent = 'Paste the LinkedIn message, HR post or job link. Details are read from the text you give me.'; $('#addSubmit').textContent = 'Add'; $('#dlgAdd').showModal(); $('#addText').focus(); break;
      case 'fill-open': if (!j) break; state.fillFor = j.id; $('#addTitle').textContent = 'Add post text'; $('#addHint').textContent = 'Paste the text of the post. Empty fields on this job are filled from it, and a copy is saved in Snapshot.'; $('#addSubmit').textContent = 'Fill details'; $('#dlgAdd').showModal(); $('#addText').focus(); break;
      case 'toggle-view': toggleDevice(); break;
      case 'settings-open': fillSettings(); $('#dlgSettings').showModal(); break;
      case 'dlg-close': t.closest('dialog').close(); break;
      case 'banner-close': state.bannerOff = true; saveUi(); renderBanner(); break;
      case 'paste-clip': try { $('#addText').value = await navigator.clipboard.readText(); } catch (err) { toast('Clipboard blocked. Long-press the box and paste.'); } break;
      case 'filter': state.filter = t.dataset.f; renderChips(); renderList(); break;
      case 'filters-toggle': { const f = $('#filters'); f.hidden = !f.hidden; if (!f.hidden) renderFilters(); break; }
      case 'filters-reset': state.f = { source: '', salary: '', from: '', to: '' }; renderFilters(); renderChips(); renderList(); break;
      case 'view': state.view = t.dataset.view; saveUi(); renderChips(); renderList(); break;
      case 'open': openJob(t.dataset.id); break;
      case 'close': closeJob(); break;
      case 'tab': state.tab = t.dataset.tab; renderPanel(); break;
      case 'style': state.style = t.dataset.style; saveUi(); if (j) regen(); break;
      case 'regen': regen(); break;
      case 'ai-draft': if (j) aiDraft(j, t); break;
      case 'followup': if (j) followup(j, t); break;
      case 'fu-add': if (j) { j.followUpAt = L.addDays(j.followUpAt && j.followUpAt > L.todayStr() ? j.followUpAt : L.todayStr(), +t.dataset.n); j.updatedAt = Date.now(); saveJobs(); renderPanel(); renderChips(); renderBanner(); } break;
      case 'copy-draft': if (j) { const ok = await copyText(`Subject: ${j.subject}\n\n${j.body}`); toast(ok ? 'Draft copied' : 'Could not copy'); if (ok) afterSend(j); } break;
      case 'copy-snap': if (j) toast((await copyText(j.snapshot.captures[+t.dataset.i].text)) ? 'Copied' : 'Could not copy'); break;
      case 'send-mail':
        if (!j) break;
        if (!j.email) { toast('Recruiter email is not available. Add it first.'); const i = $('[data-field="email"]', el.panel); if (i) i.focus(); break; }
        window.location.href = L.mailtoUrl(j.email, j.subject, j.body);
        setTimeout(() => afterSend(j), 600);
        break;
      case 'share-resume': if (j) shareWithResume(j); break;
      case 'gmail-send': if (j) gmailSend(j, t); break;
      case 'secs': state.page = t.dataset.sec; state.section = t.dataset.sec; state.filter = 'all'; state.sel = null; saveUi(); render(); break;
      case 'page': state.page = t.dataset.page; state.sel = null; saveUi(); render(); break;
      case 'goto': { const g = state.jobs.find((x) => x.id === t.dataset.id); if (g) { state.page = L.section(g); state.section = state.page; state.filter = 'all'; state.q = ''; el.q.value = ''; saveUi(); openJob(g.id); render(); } break; }
      case 'unarchive-id': { const g = state.jobs.find((x) => x.id === t.dataset.id); if (g) { g.archived = false; g.updatedAt = Date.now(); log(g, 'event', 'Restored', ''); saveJobs(); state.sel = null; render(); toast('Restored'); } break; }
      case 'export-csv': exportCsv(); break;
      case 'notify-enable': try { const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Desktop reminders are on' : 'Notifications are blocked in this browser'); if (p === 'granted') remindDue(); } catch (err) { toast('This browser does not support notifications'); } break;
      case 'goto-followups': state.page = 'tracking'; state.section = 'tracking'; state.filter = 'followup'; saveUi(); render(); break;
      case 'set-status': if (j) setStatus(j, t.dataset.s, 'Updated by you'); break;
      case 'agent-applied': if (j) { j.appliedBy = 'you'; if (!j.appliedVia && j.applyOn) j.appliedVia = APPLIED_VIA.includes(j.applyOn) ? j.applyOn : 'Company website'; if (j.agent) j.agent = Object.assign({}, j.agent, { state: 'Applied by you' }); if (j.nextAction && /apply/i.test(j.nextAction)) { j.nextAction = ''; j.nextActionAt = ''; } setStatus(j, 'applied', 'Applied by you (found by Claude)'); } break;
      case 'open-att': if (j) openAttachment(j, t.dataset.aid); break;
      case 'copy-bmk': { const v = $('#bmk').value; if (v && await copyText(v)) toast('Bookmark code copied'); break; }
      case 'copy-cap': { const v = $('#capUrl').value; if (v && await copyText(v)) toast('Link copied'); break; }
      case 'sync-now': await cloudPull(true); break;
      case 'sign-out':
        if (jobsSync && jobsSync.pending()) { toast('Some changes have not synced yet. Connect to the internet and try again.'); break; }
        await C.signOut();
        localStorage.removeItem(KEY_JOBS); localStorage.removeItem(KEY_PROFILE);
        Object.keys(localStorage).filter((k) => k.startsWith('jobtrack.sync.')).forEach((k) => localStorage.removeItem(k));
        location.reload(); break;
      case 'archive': if (j) { j.archived = true; j.updatedAt = Date.now(); log(j, 'event', 'Archived', ''); saveJobs(); state.sel = null; render(); toast('Archived. Find it under Archive.', 'Undo', () => { j.archived = false; log(j, 'event', 'Restored', ''); saveJobs(); render(); }); } break;
      case 'unarchive': if (j) { j.archived = false; j.updatedAt = Date.now(); log(j, 'event', 'Restored', ''); saveJobs(); state.sel = null; render(); toast('Restored'); } break;
      case 'mark-applied': if (j) setStatus(j, 'applied', 'Marked as applied'); break;
      case 'run-match': if (j) runMatch(j, t); break;
      case 'add-round': if (j) { j.rounds = (j.rounds || []).concat([{ kind: ROUND_KINDS[Math.min((j.rounds || []).length, 5)], result: 'Pending', mode: 'Video call', at: '', who: '', where: '', notes: '' }]); j.updatedAt = Date.now(); log(j, 'event', 'Interview round added', 'Round ' + j.rounds.length); saveJobs(); renderPanel(); } break;
      case 'del-round': if (j) { j.rounds = (j.rounds || []).filter((_, i) => i !== +t.dataset.i); j.updatedAt = Date.now(); saveJobs(); renderPanel(); } break;
      case 'add-contact': if (j) { j.contacts = (j.contacts || []).concat([{ name: '', role: '', email: j.email || '', phone: '' }]); j.updatedAt = Date.now(); saveJobs(); renderPanel(); } break;
      case 'del-contact': if (j) { j.contacts = (j.contacts || []).filter((_, i) => i !== +t.dataset.i); j.updatedAt = Date.now(); saveJobs(); renderPanel(); } break;
      case 'add-note': {
        if (!j) break;
        const txt = $('#noteText').value.trim();
        if (!txt) { toast('Write a note first'); break; }
        state.noteKind = $('#noteKind').value;
        log(j, 'note', state.noteKind, txt); j.updatedAt = Date.now(); saveJobs(); renderPanel(); renderList();
        break;
      }
      case 'delete':
        if (!j) break;
        if (t.classList.contains('armed')) {
          try { await idb.del('resume:' + j.id); } catch (err) { /* ignore */ }
          if (C.signedIn()) { j.deleted = true; j.updatedAt = Date.now(); state.tomb.push(j); }
          state.jobs = state.jobs.filter((x) => x.id !== j.id); state.sel = null; saveJobs(); render(); toast('Job deleted');
        } else {
          t.classList.add('armed'); t.textContent = 'Tap to confirm';
          setTimeout(() => { if (t.isConnected) { t.classList.remove('armed'); t.innerHTML = ico('trash', 18); } }, 3000);
        }
        break;
      case 'sync': runSync(true); break;
      case 'theme': state.theme = t.dataset.v; saveUi(); applyTheme(); break;
      case 'resume-remove': try { await idb.del('resume'); } catch (err) { /* ignore */ } state.profile.resume = null; saveProfile(); fillSettings(); renderPanel(); break;
      case 'gmail-connect': {
        const id = $('#gClientId').value.trim();
        if (!id) { toast('Paste your Client ID first'); break; }
        t.disabled = true;
        try { await G.connect(id); fillSettings(); render(); toast('Gmail connected'); runSync(true); } catch (err) { toast(errText(err)); }
        t.disabled = false;
        break;
      }
      case 'gmail-disconnect': G.disconnect(); fillSettings(); render(); toast('Gmail disconnected'); break;
      case 'export': {
        const blob = new Blob([JSON.stringify({ jobs: state.jobs, profile: Object.assign({}, state.profile, { resume: null }) }, null, 2)], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `jobtrack-backup-${L.todayStr()}.json`;
        document.body.appendChild(a); a.click(); a.remove(); break;
      }
      case 'reset':
        if (t.dataset.armed) {
          if (C.signedIn()) { state.jobs.forEach((j) => { j.deleted = true; state.tomb.push(j); }); }
          state.jobs = []; state.sel = null; saveJobs(); try { await idb.del('resume'); } catch (err) { /* ignore */ }
          state.profile.resume = null; saveProfile(); render(); fillSettings(); $('#dlgSettings').close(); toast('All data erased');
        } else {
          t.dataset.armed = '1'; t.textContent = 'Tap again to erase';
          setTimeout(() => { delete t.dataset.armed; t.textContent = 'Erase all data'; }, 3000);
        }
        break;
      case 'install': if (installEvt) { installEvt.prompt(); installEvt = null; $('#installBox').hidden = true; } break;
    }
  });

  async function runMatch(j, btn) {
    const rec = await getResumeFor(j);
    await withBusy(btn, 'Comparing…', async () => {
      let m = null;
      if (AIx.enabled()) { try { m = await AIx.assess(j, state.profile, rec && rec.text); } catch (e) { toast('AI unavailable, used keyword match: ' + errText(e)); } }
      if (!m) m = L.assessMatch(j.skills, rec && rec.text, state.profile.skills);
      m.at = Date.now(); m.resume = rec ? rec.name : '';
      j.match = m; saveJobs(); renderPanel();
    });
  }

  function updateHeader(j) {
    const r = $('#phRole'), s = $('#phSub');
    if (r) r.textContent = j.role || 'Position not captured';
    if (s) s.textContent = coLabel(j) + (TYPE_SHORT[j.companyType] ? ' · ' + TYPE_LABEL[j.companyType] : '');
  }

  let inputT;
  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'pcActQ') { state.pcQ = t.value; const r = $('#pcRows'); if (r) r.innerHTML = pcRowsHtml(); return; }
    const sub = t.dataset && (t.dataset.rnd || t.dataset.ctc);
    if (sub) {
      const j = cur(); if (!j) return;
      const [i, k] = sub.split(':'); const key = t.dataset.rnd ? 'rounds' : 'contacts';
      j[key] = (j[key] || []).map((x, n) => (n === +i ? Object.assign({}, x, { [k]: t.value }) : x)); j.updatedAt = Date.now();
      clearTimeout(inputT); inputT = setTimeout(() => { saveJobs(); renderList(); }, 400);
      return;
    }
    const f = t.dataset && t.dataset.field;
    if (f) {
      const j = cur(); if (!j) return;
      j[f] = t.value; j.updatedAt = Date.now();
      if (FIELD_KEYS.includes(f)) { j.src[f] = 'manual'; const p = $(`[data-prov="${f}"]`); if (p) p.innerHTML = prov(j, f); }
      if (f === 'subject' || f === 'body') j.edited = true;
      if (f === 'email') { const tl = $('#toLine'); if (tl) tl.innerHTML = j.email ? esc(j.email) : '<span class="missing">Recruiter email not available. Add it above.</span>'; }
      if (['role', 'company', 'companyType'].includes(f)) updateHeader(j);
      clearTimeout(inputT); inputT = setTimeout(() => { saveJobs(); renderList(); renderMetrics(); }, 400);
      return;
    }
    const pf = t.dataset && t.dataset.pf;
    if (pf) { state.profile[pf] = t.value; saveProfile(); return; }
    if (t.dataset && t.dataset.ui === 'attach') { state.attach = t.checked; saveUi(); renderPanel(); return; }
    if (t.id === 'aiKey') { if (!/^•+$/.test(t.value)) { AIx.setKey(t.value); renderPanel(); } return; }
    if (t.id === 'gClientId') { G.setClientId(t.value); return; }
  });

  document.addEventListener('change', async (e) => {
    const t = e.target;
    const j = cur();
    const ctl = t.dataset && t.dataset.ctl;
    if (ctl === 'status' && j) { setStatus(j, t.value, 'Updated by you'); return; }
    if (ctl === 'followUp' && j) { j.followUpAt = t.value; j.updatedAt = Date.now(); saveJobs(); renderPanel(); renderChips(); renderBanner(); return; }
    if (ctl === 'resmode' && j) { j.resumeMode = t.value; saveJobs(); renderPanel(); return; }
    if (ctl === 'jobresume' && j) {
      const f = t.files[0]; if (!f) return;
      if (f.size > 8 * 1024 * 1024) { toast('Resume is over 8 MB'); return; }
      try { j.resumeCustom = await storeResume('resume:' + j.id, f); j.resumeMode = 'custom'; j.updatedAt = Date.now(); saveJobs(); renderPanel(); toast('Resume saved for this job only. Your default is unchanged.'); } catch (err) { toast('Could not store the resume'); }
      return;
    }
    const f = t.dataset && t.dataset.field;
    if (f && j && DRAFT_FIELDS.includes(f) && !j.edited && j.draftKind === 'application') {
      const d = buildRuleDraft(j); j.subject = d.subject; j.body = d.body; saveJobs();
      const s = $('[data-field="subject"]'), b = $('[data-field="body"]');
      if (s) s.value = j.subject; if (b) b.value = j.body;
    }
    if (f === 'companyType' || f === 'workMode' || f === 'source' || ['priority', 'appliedVia', 'offerDecision'].includes(f)) { saveJobs(); renderList(); }
    if (t.dataset && (t.dataset.rnd || t.dataset.ctc) && j) { saveJobs(); renderList(); renderPanel(); }
    if (t.id === 'noteKind') state.noteKind = t.value;
    if (t.id === 'aiModel') AIx.setModel(t.value);
    if (t.id === 'pcActF') { state.pcF = t.value; const r = $('#pcRows'); if (r) r.innerHTML = pcRowsHtml(); return; }
    if (t.id === 'mailScanOn') { state.mailScan = t.checked; saveUi(); }
    if (t.id === 'aiProv') { AIx.setProvider(t.value); fillAi(); renderPanel(); }
    if (t.id === 'aiBase') { AIx.setCustomBase(t.value); renderPanel(); }
    if (['fSource', 'fSalary', 'fFrom', 'fTo'].includes(t.id)) {
      state.f = { source: $('#fSource').value, salary: $('#fSalary').value, from: $('#fFrom').value, to: $('#fTo').value };
      renderChips(); renderList();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tg = e.target; if (tg && /^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) return;
    if (document.querySelector('dialog[open]')) return;
    if (e.key === 'n') { e.preventDefault(); document.querySelector('[data-act="add-open"]').click(); }
    else if (e.key === '/') { e.preventDefault(); if (isPc() && gq) gq.focus(); else if (!el.layout.hidden) el.q.focus(); }
    else if (e.key === 'j' || e.key === 'k') {
      if (el.layout.hidden) return;
      const ids = visible().map((x) => x.id); if (!ids.length) return;
      const i = ids.indexOf(state.sel); const n = e.key === 'j' ? Math.min(ids.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
      openJob(ids[n]);
    } else if (e.key === 'e') { const b = document.querySelector('#panel [data-act="archive"]'); if (b) b.click(); }
  });
  el.q.addEventListener('input', () => { state.q = el.q.value; renderList(); });
  const gq = $('#gq');
  if (gq) gq.addEventListener('input', () => {
    const v = gq.value; state.q = v; el.q.value = v;
    if (v && !['inbox', 'tracking', 'archive'].includes(state.page)) { state.page = 'tracking'; state.section = 'tracking'; state.filter = 'all'; saveUi(); render(); } else renderList();
  });
  $('#fSalary').addEventListener('input', (e) => { state.f.salary = e.target.value; renderChips(); renderList(); });

  $('#addForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const ta = $('#addText'); const v = ta.value.trim();
    if (!v) { toast('Paste a job post or link first'); return; }
    const btn = $('#addSubmit'); btn.disabled = true;
    try {
      if (state.fillFor) {
        const j = state.jobs.find((x) => x.id === state.fillFor);
        if (j) {
          let p = L.extractProfile({ text: v });
          if (AIx.enabled() && hasBody(p)) { try { p = await aiMerge(p, p.raw); } catch (err) { toast('AI unavailable, used built-in rules'); } }
          mergeParsed(j, p, v, 'Pasted text'); saveJobs(); render(); toast('Details filled from the text');
        }
      } else { await intake({ text: v }, 'Pasted text'); }
      ta.value = ''; $('#dlgAdd').close();
    } finally { btn.disabled = false; }
  });

  $('#resumeFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 8 * 1024 * 1024) { toast('Resume is over 8 MB'); return; }
    try { state.profile.resume = await storeResume('resume', f); saveProfile(); fillSettings(); renderPanel(); toast('Default resume saved on this device'); } catch (err) { toast('Could not store the resume in this browser'); }
    e.target.value = '';
  });

  $('#importFile').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!Array.isArray(data.jobs)) throw new Error('bad file');
      state.jobs = data.jobs.map(normalizeJob);
      if (data.profile) state.profile = Object.assign({}, state.profile, data.profile, { resume: state.profile.resume });
      saveJobs(); saveProfile(); state.sel = null; render(); fillSettings(); toast(`Imported ${data.jobs.length} jobs`);
    } catch (err) { toast('That file is not a Jobfolio backup'); }
    e.target.value = '';
  });

  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && G.hasToken() && Date.now() - state.lastSync > 2 * 60000) runSync(false); });
  setInterval(() => { if (!document.hidden && G.hasToken()) runSync(false); }, 5 * 60000);
  // keep dates honest: re-draw when the day changes, the window is resized across the phone/laptop line, or the tab wakes up
  let lastDay = dayKey(Date.now());
  const clockTick = () => { const k = dayKey(Date.now()); if (k !== lastDay) { lastDay = k; render(); } else { const dp = $('#datePill'); if (dp) dp.textContent = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); } };
  setInterval(clockTick, 30000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) clockTick(); });
  addEventListener('resize', () => { const before = document.documentElement.dataset.view; applyDevice(); if (document.documentElement.dataset.view !== before) { state.view = isPc() ? 'board' : 'list'; saveUi(); render(); } });

  // ---------- cloud sync ----------
  const syncKey = (n) => `jobtrack.sync.${C.uid()}.${n}`;
  const cloudStatus = (st) => {
    const d = $('#cloudDot'); if (!d) return;
    d.hidden = false; d.className = 'cdot ' + (st.state === 'synced' ? 'ok' : 'off');
    d.title = st.state === 'synced' ? 'Synced across your devices' : `Offline. ${st.pending || 0} change(s) will sync when you are back online.`;
  };
  const keepIdentity = (existing, incoming) => { Object.keys(existing).forEach((k) => delete existing[k]); return Object.assign(existing, incoming); };

  async function startCloud() {
    state.profile.id = 'profile';
    jobsSync = SC.create({
      transport: C.jobsTransport(),
      store: {
        get: () => state.jobs.concat(state.tomb),
        set: (list) => {
          const have = new Map(state.jobs.concat(state.tomb).map((j) => [j.id, j]));
          const out = list.map((r) => { const ex = have.get(r.id); if (ex === r) return r; const n = normalizeJob(r); return ex ? keepIdentity(ex, n) : n; });
          const sp = splitTomb(out); state.jobs = sp.live; state.tomb = sp.tomb;
        },
      },
      persist: { load: () => load(syncKey('jobs'), {}), save: (x) => save(syncKey('jobs'), x) },
      onChange: () => { persistJobs(); render(); },
      afterRemote: () => repairRaw(),
      onStatus: cloudStatus,
    });
    profSync = SC.create({
      transport: C.profileTransport(),
      store: { get: () => [state.profile], set: (l) => { if (l[0]) keepIdentity(state.profile, Object.assign({}, DEFAULT_PROFILE, l[0])); } },
      persist: { load: () => load(syncKey('profile'), {}), save: (x) => save(syncKey('profile'), x) },
      onChange: () => { persistProfile(); if ($('#dlgSettings').open) fillSettings(); ensureResume('resume', state.profile.resume); },
      onStatus: () => {},
    });
    await cloudPull(false);
    jobsSync.start(); profSync.start();
    jobsSync.changed(); profSync.changed();          // push anything edited while signed out or offline
    setInterval(() => { jobsSync.flush(); profSync.flush(); }, 30000);
    addEventListener('online', () => cloudPull(false));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cloudPull(false); });
  }
  // Items saved by the server (quick capture) arrive raw. Fill them here with the same extraction the app uses.
  function repairRaw() {
    let n = 0;
    state.jobs.forEach((j) => {
      if (j.repaired || j.role || j.company) return;
      const text = ((j.snapshot && j.snapshot.captures) || []).map((c) => c.text).join('\n');
      if (text.replace(/https?:\/\/\S+/g, '').trim().length < 40) return;
      const p = L.extractProfile({ text });
      const filled = L.applyParsed(j, p, 'posting');
      j.repaired = true;
      if (!j.edited && !j.body && j.role) { const d = buildRuleDraft(j); j.subject = d.subject; j.body = d.body; }
      if (filled) { log(j, 'event', 'Details extracted', filled + ' fields filled', Date.now()); n++; }
    });
    if (n) saveJobs();
    return n;
  }
  let pulling = false;
  async function cloudPull(manual) {
    if (!jobsSync || pulling) return;
    pulling = true;
    try {
      await profSync.pull(); await jobsSync.pull();
      repairRaw();
      render();
      retryUploads();
      if (state.jobs.some((j) => j.enrich === 'pending' || j.enrich === 'retry')) C.kick();
      state.jobs.forEach((j) => { if (j.resumeCustom) ensureResume('resume:' + j.id, j.resumeCustom); });
      if (manual) toast('Synced');
    } catch (e) { cloudStatus({ state: 'offline', pending: jobsSync.pending() }); if (manual) toast('Could not reach the server'); }
    pulling = false;
  }

  function showAuth() {
    return new Promise((resolve) => {
      const box = $('#auth'), form = $('#authForm'); let mode = 'in';
      box.hidden = false;
      const setMode = (m) => { mode = m; $('#authGo').textContent = m === 'in' ? 'Sign in' : 'Create account'; $('#authAlt').textContent = m === 'in' ? 'Create account' : 'I already have an account'; $('#authPass').autocomplete = m === 'in' ? 'current-password' : 'new-password'; };
      $('#authAlt').onclick = () => setMode(mode === 'in' ? 'up' : 'in');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const msg = $('#authMsg'); msg.textContent = 'One moment…';
        try {
          const email = $('#authEmail').value.trim(), pw = $('#authPass').value;
          const sess = mode === 'in' ? await C.signIn(email, pw) : await C.signUp(email, pw);
          if (!sess) { msg.textContent = 'Check your email to confirm the account, then sign in.'; setMode('in'); return; }
          box.hidden = true; resolve();
        } catch (err) { msg.textContent = /Invalid login/i.test(err.message) ? 'Wrong email or password.' : err.message || 'Could not sign in'; }
      };
    });
  }
  async function cloudGate() {
    if (!C.enabled) return;
    try { await C.init(); } catch (e) { /* offline */ }
    if (C.signedIn()) return;
    if (!navigator.onLine && state.jobs.length) return;   // offline with a cached inbox: work from the cache, sync later
    await showAuth();
  }
  async function fillAccount() {
    const box = $('#acctBox'); box.hidden = !C.signedIn();
    if (!C.signedIn()) return;
    $('#acctInfo').textContent = `Signed in as ${C.email()}. Every change is saved to your account and appears on your other devices.`;
    try { await profSync.flush(); const tok = await C.captureToken(); $('#capUrl').value = tok ? `${C.url}/functions/v1/capture?token=${tok}` : 'Available once your profile has synced'; } catch (e) { /* offline */ }
  }

  // shares that arrived while the app was closed (service worker stored them) and the saved confirmation
  function savedOverlay(n) {
    const o = $('#saved'); $('#savedSub').textContent = n > 1 ? `${n} items` : 'Review it whenever you are ready';
    o.hidden = false; hydrateIcons();
    setTimeout(() => { try { window.close(); } catch (e) { /* not allowed */ } o.hidden = true; }, 1300);
  }
  async function handleShares() {
    let q = []; try { q = (await idb.get('shares')) || []; if (q.length) await idb.set('shares', []); } catch (e) { return 0; }
    for (const sh of q) await intake({ title: sh.title || '', text: sh.text || '', url: sh.url || '', files: sh.files || [] }, 'Shared from phone', { force: !!(sh.files && sh.files.length) });
    return q.length;
  }

  function bookmarklet() {
    const app = location.origin + location.pathname;
    const js = "(function(){var s=String(getSelection()||'').trim()||((document.querySelector('main')||document.body).innerText||'');var d=JSON.stringify({t:document.title,x:s.slice(0,6000),u:location.href});var b=btoa(unescape(encodeURIComponent(d))).replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=+$/,'');var w=window.open('" + app + "#cap='+b,'_blank');if(!w)location.href='" + app + "#cap='+b})()";
    return 'javascript:' + js;
  }
  let pendingCap = null;
  // ---------- boot ----------
  hydrateIcons();
  applyTheme();
  applyDevice();
  render();
  boot();
  async function boot() {
    await cloudGate();
    if (C.signedIn()) { try { await startCloud(); } catch (e) { cloudStatus({ state: 'offline', pending: 0 }); } }
    render();
    let n = 0;
    try { n = await handleShares(); } catch (e) { /* ignore */ }
    if (pendingCap) { try { await intake({ title: pendingCap.t || '', text: pendingCap.x || '', url: pendingCap.u || '' }, 'Saved from browser'); n += 1; savedOverlay(1); } catch (e) { /* ignore */ } pendingCap = null; }
    const p = new URLSearchParams(location.search);
    if (p.has('title') || p.has('text') || p.has('url')) {
      n += 1; await intake({ title: p.get('title') || '', text: p.get('text') || '', url: p.get('url') || '' }, 'Shared from phone');
    }
    if (n && (p.has('shared') || p.has('title') || p.has('text') || p.has('url'))) { savedOverlay(n); history.replaceState(null, '', location.pathname); }
    if (!state.profile.name && !state.jobs.length && !n) setTimeout(() => { fillSettings(); try { $('#dlgSettings').showModal(); } catch (e) { /* ignore */ } }, 400);
    if (G.connected() && G.hasToken()) runSync(false);
    remindDue();
  }

  try {
    const hc = location.hash;
    if (hc.startsWith('#cap=')) {
      const b = hc.slice(5).replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(b + '==='.slice((b.length + 3) % 4));
      const d = JSON.parse(decodeURIComponent(escape(bin)));
      history.replaceState(null, '', location.pathname + location.search);
      pendingCap = d;
    }
  } catch (e) { /* ignore a bad bookmark payload */ }
  try {
    const h = location.hash;
    if (h.startsWith('#setup=')) {
      const data = JSON.parse(JobLib.fromB64Url(h.slice(7)));
      if (data.profile) { state.profile = Object.assign({}, state.profile, data.profile); saveProfile(); }
      if (data.clientId) G.setClientId(data.clientId);
      history.replaceState(null, '', location.pathname + location.search);
      toast('Your details were loaded');
    }
  } catch (e) { /* ignore a bad setup link */ }

  if ('serviceWorker' in navigator) { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) { /* sandboxed */ } }

  window.__jobtrack = { state, intake, render, runSync };
})();
