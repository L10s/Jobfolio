/* Cloud glue: Supabase auth, transport for the sync core, file storage, realtime.
   Active only when config.js has a Supabase URL and publishable key; otherwise the app runs locally on this device. */
(function (root) {
  'use strict';
  const cfg = root.JT_CONFIG || {};
  const enabled = !!(cfg.supabaseUrl && cfg.supabaseKey && root.supabase);
  let sb = null, session = null;
  if (enabled) {
    sb = root.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'jobtrack.auth.v1' } });
  }
  const uid = () => (session && session.user && session.user.id) || null;

  async function init() {
    if (!enabled) return null;
    const { data } = await sb.auth.getSession();
    session = data.session;
    sb.auth.onAuthStateChange((_e, s) => { session = s; });
    return session;
  }
  async function signIn(email, password) {
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) throw error;
    session = data.session;
    return session;
  }
  async function signUp(email, password) {
    const { data, error } = await sb.auth.signUp({ email, password });
    if (error) throw error;
    session = data.session;
    return session; // null when the project requires email confirmation
  }
  async function signOut() { if (sb) await sb.auth.signOut(); session = null; }

  const isNetErr = (e) => !e || /fetch|network|failed|timeout/i.test(String(e.message || e));

  // ---- transports for SyncCore ----
  function jobsTransport() {
    return {
      async list() {
        const out = []; let from = 0;
        for (;;) { // page through everything, never silently truncate
          const { data, error } = await sb.from('jobs').select('id,rev,data').order('updated_at', { ascending: false }).range(from, from + 499);
          if (error) throw error;
          data.forEach((r) => out.push(Object.assign({}, r.data, { id: r.id, rev: r.rev })));
          if (data.length < 500) break;
          from += 500;
        }
        return out;
      },
      async upsert(rec, expectedRev) {
        const { data, error } = await sb.rpc('upsert_job', { p_id: rec.id, p_data: rec, p_expected: expectedRev, p_link: rec.linkKey || '' });
        if (error) throw error;
        return data;
      },
      subscribe(cb) {
        const ch = sb.channel('jobs-' + uid()).on('postgres_changes', { event: '*', schema: 'public', table: 'jobs', filter: 'user_id=eq.' + uid() }, (p) => {
          const r = p.new; if (r && r.id) cb(Object.assign({}, r.data, { id: r.id, rev: r.rev }));
        }).subscribe();
        return () => sb.removeChannel(ch);
      },
    };
  }
  function profileTransport() {
    return {
      async list() {
        const { data, error } = await sb.from('profiles').select('data,rev').maybeSingle();
        if (error) throw error;
        return data ? [Object.assign({}, data.data, { id: 'profile', rev: data.rev })] : [];
      },
      async upsert(rec, expectedRev) {
        const { data, error } = await sb.rpc('upsert_profile', { p_data: rec, p_expected: expectedRev });
        if (error) throw error;
        return data;
      },
      subscribe(cb) {
        const ch = sb.channel('profile-' + uid()).on('postgres_changes', { event: '*', schema: 'public', table: 'profiles', filter: 'user_id=eq.' + uid() }, (p) => {
          const r = p.new; if (r && r.data) cb(Object.assign({}, r.data, { id: 'profile', rev: r.rev }));
        }).subscribe();
        return () => sb.removeChannel(ch);
      },
    };
  }

  // ---- files ----
  const clean = (n) => String(n || 'file').replace(/[^\w.\-]+/g, '_').slice(-80);
  async function upload(path, blob, type) {
    const { error } = await sb.storage.from('files').upload(path, blob, { upsert: true, contentType: type || blob.type || 'application/octet-stream' });
    if (error) throw error;
    return path;
  }
  async function download(path) {
    const { data, error } = await sb.storage.from('files').download(path);
    if (error) throw error;
    return data;
  }
  const resumePath = (key) => `${uid()}/resume/${key === 'resume' ? 'default' : key.replace(/^resume:/, '')}`;
  const attachPath = (jobId, id, name) => `${uid()}/inbox/${jobId}/${id}-${clean(name)}`;

  async function captureToken() {
    const { data } = await sb.from('profiles').select('capture_token').maybeSingle();
    return data && data.capture_token || '';
  }
  // ask the server to prepare queued items now (the schedule also does this)
  async function kick() {
    try { await sb.functions.invoke('process-inbox', { body: {} }); } catch (e) { /* the schedule will pick it up */ }
  }

  root.Cloud = { enabled, init, signIn, signUp, signOut, uid, email: () => session && session.user && session.user.email, signedIn: () => !!session, jobsTransport, profileTransport, upload, download, resumePath, attachPath, captureToken, kick, isNetErr, url: cfg.supabaseUrl };
})(typeof self !== 'undefined' ? self : this);
