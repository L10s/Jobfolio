/* Gmail connection: sign-in, send, and reply lookup. Runs fully in the browser. */
(function (root) {
  'use strict';
  const SCOPES = 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly';
  const API = 'https://gmail.googleapis.com/gmail/v1/users/me';
  const KEY = 'jobtrack.gmail.v1';
  const AUTO_RE = /automatic reply|auto-?reply|out of office|delivery status|undeliverable|delivery failure/i;

  let st = { clientId: '', token: '', exp: 0, email: '' };
  try { Object.assign(st, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* none */ }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } };

  const hasToken = () => !!st.token && Date.now() < st.exp;
  const connected = () => !!(st.clientId && st.email);

  let gis = null;
  function loadGis() {
    if (root.google && root.google.accounts && root.google.accounts.oauth2) return Promise.resolve();
    if (!gis) {
      gis = new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.onload = res;
        s.onerror = () => { gis = null; rej(new Error('Could not load Google sign-in. Check your connection.')); };
        document.head.appendChild(s);
      });
    }
    return gis;
  }

  async function requestToken(prompt) {
    if (!st.clientId) throw new Error('Add your Google Client ID first');
    await loadGis();
    return new Promise((res, rej) => {
      const tc = root.google.accounts.oauth2.initTokenClient({
        client_id: st.clientId,
        scope: SCOPES,
        callback: (r) => {
          if (r.error) return rej(new Error(r.error_description || r.error));
          st.token = r.access_token;
          st.exp = Date.now() + ((r.expires_in || 3600) - 60) * 1000;
          persist();
          res(st.token);
        },
        error_callback: (e) => rej(new Error((e && e.type) || 'popup_failed')),
      });
      tc.requestAccessToken({ prompt });
    });
  }

  async function ensure(interactive) {
    if (hasToken()) return;
    if (!interactive) throw new Error('expired');
    await requestToken('');
  }

  async function call(path, opts) {
    const o = opts || {};
    const r = await fetch(API + path, Object.assign({}, o, { headers: Object.assign({ Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' }, o.headers || {}) }));
    if (r.status === 401) { st.token = ''; st.exp = 0; persist(); throw new Error('expired'); }
    if (!r.ok) {
      let m = r.statusText || 'Request failed';
      try { const j = await r.json(); if (j.error && j.error.message) m = j.error.message; } catch (e) { /* ignore */ }
      throw new Error(m);
    }
    return r.status === 204 ? null : r.json();
  }

  const hdr = (m, name) => {
    const h = ((m.payload && m.payload.headers) || []).find((x) => x.name.toLowerCase() === name.toLowerCase());
    return h ? h.value : '';
  };

  function blobToB64(blob) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1] || '');
      fr.onerror = () => rej(fr.error);
      fr.readAsDataURL(blob);
    });
  }

  async function connect(clientId) {
    st.clientId = String(clientId).trim();
    st.token = ''; st.exp = 0;
    await requestToken('consent');
    const p = await call('/profile');
    st.email = p.emailAddress;
    persist();
    return st.email;
  }

  function disconnect() {
    try { if (st.token && root.google) root.google.accounts.oauth2.revoke(st.token, () => {}); } catch (e) { /* ignore */ }
    st = { clientId: st.clientId, token: '', exp: 0, email: '' };
    persist();
  }

  async function send(o) {
    await ensure(true);
    let inReplyTo = '';
    if (o.threadId && o.replyToMsgId) {
      try { inReplyTo = hdr(await call(`/messages/${o.replyToMsgId}?format=metadata&metadataHeaders=Message-ID`), 'Message-ID'); } catch (e) { /* send unthreaded */ }
    }
    let attachment = null;
    if (o.attachment) attachment = { name: o.attachment.name, type: o.attachment.type, base64: await blobToB64(o.attachment.blob) };
    const raw = JobLib.buildMime({ to: o.to, subject: o.subject, body: o.body, attachment, inReplyTo });
    const payload = { raw: JobLib.b64url(raw) };
    if (o.threadId) payload.threadId = o.threadId;
    return call('/messages/send', { method: 'POST', body: JSON.stringify(payload) });
  }

  // Look for new incoming mail for each job. Returns raw messages; the app decides what they mean.
  async function sync(jobs, interactive) {
    await ensure(interactive);
    const me = (st.email || '').toLowerCase();
    const out = [];
    for (const job of jobs) {
      try {
        const ids = new Set();
        if (job.threadId) {
          const th = await call(`/threads/${job.threadId}?format=minimal`);
          (th.messages || []).forEach((m) => ids.add(m.id));
        }
        const addr = (job.email || '').toLowerCase();
        if (addr) {
          const dom = JobLib.domainOf(addr);
          const since = Math.floor(((job.sentAt || job.appliedAt || job.createdAt) - 3600000) / 1000);
          const q = `after:${since} from:(${addr}${dom ? ' OR ' + dom : ''})`;
          const r = await call(`/messages?q=${encodeURIComponent(q)}&maxResults=10`);
          (r.messages || []).forEach((m) => ids.add(m.id));
        }
        const seen = new Set(job.seen || []);
        const messages = [];
        const done = [];
        for (const id of ids) {
          if (seen.has(id)) continue;
          const m = await call(`/messages/${id}?format=full`);
          done.push(id);
          const from = hdr(m, 'From');
          const subject = hdr(m, 'Subject');
          if ((m.labelIds || []).includes('SENT') || (me && from.toLowerCase().includes(me))) continue;
          if (AUTO_RE.test(subject) || /mailer-daemon|postmaster/i.test(from)) continue;
          messages.push({ id, threadId: m.threadId, from, subject, snippet: m.snippet || '', text: JobLib.extractText(m.payload), at: Number(m.internalDate) || Date.now() });
        }
        messages.sort((a, b) => a.at - b.at);
        out.push({ id: job.id, messages, seen: done });
      } catch (e) {
        if (e.message === 'expired') throw e;
      }
    }
    return out;
  }

  // Scan the whole mailbox for job related mail (portal confirmations, replies, interview and offer mails).
  // `skip` is a Set of message ids already handled. Returns messages worth acting on plus every id looked at.
  async function scan(sinceMs, skip, interactive) {
    await ensure(interactive);
    const me = (st.email || '').toLowerCase();
    const after = Math.floor(sinceMs / 1000);
    const q = `after:${after} -in:sent -in:drafts -in:spam -in:trash (${JobLib.MAIL_QUERY})`;
    const ids = []; let token = '';
    for (let page = 0; page < 4; page++) {
      const r = await call(`/messages?q=${encodeURIComponent(q)}&maxResults=100${token ? '&pageToken=' + token : ''}`);
      (r.messages || []).forEach((m) => { if (!skip.has(m.id)) ids.push(m.id); });
      token = r.nextPageToken || ''; if (!token) break;
    }
    const messages = [], looked = [];
    const one = async (id) => {
      try {
        const meta = await call(`/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`);
        looked.push(id);
        const from = hdr(meta, 'From'), subject = hdr(meta, 'Subject');
        if ((meta.labelIds || []).includes('SENT') || (me && from.toLowerCase().includes(me))) return;
        const c = JobLib.classifyMail(from, subject, meta.snippet || '');
        if (!c.kind || c.kind === 'alert') return;
        const full = await call(`/messages/${id}?format=full`);
        const text = JobLib.extractText(full.payload);
        const c2 = JobLib.classifyMail(from, subject, text || meta.snippet || '');
        if (!c2.kind || c2.kind === 'alert') return;
        messages.push({ id, threadId: meta.threadId, from, subject, snippet: meta.snippet || '', text, at: Number(meta.internalDate) || Date.now(), kind: c2.kind, status: c2.status, source: c2.platform.source });
      } catch (e) { if (e.message === 'expired') throw e; }
    };
    for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map(one));
    messages.sort((a, b) => a.at - b.at);
    return { messages, looked };
  }

  root.Gmail = {
    scan,
    connected, hasToken,
    email: () => st.email,
    clientId: () => st.clientId,
    setClientId: (id) => { st.clientId = String(id).trim(); persist(); },
    connect, disconnect, send, sync,
  };
})(typeof self !== 'undefined' ? self : this);
