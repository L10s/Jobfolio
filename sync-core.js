/* Jobfolio sync core. Transport-agnostic, so it runs against Supabase in the app and a fake server in tests.
 *
 * Model: every record has { id, rev, ft }.
 *   rev = server revision (optimistic concurrency). ft = per-field "last edited" timestamps.
 * Local edits are detected by diffing against the last server copy (the "shadow"), so the app can mutate
 * records freely and only has to call changed() afterwards.
 * Conflicts are merged field by field (newer edit wins); history-like arrays are unioned, so nothing is lost.
 */
(function (root) {
  'use strict';

  const SKIP = new Set(['ft', 'rev']);
  const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // append-only collections: union by key, never dropped on merge
  const UNIONS = {
    history: (h) => [h.at, h.t, h.label, h.note].join('|'),
    seen: (x) => String(x),
    attachments: (a) => a.id || a.path || a.name,
  };
  const capKey = (c) => [c.at, (c.text || '').slice(0, 80)].join('|');

  function union(a, b, keyOf, sortBy) {
    const m = new Map();
    (b || []).concat(a || []).forEach((x) => { const k = keyOf(x); if (!m.has(k)) m.set(k, x); });
    const out = [...m.values()];
    return sortBy ? out.sort((x, y) => (x[sortBy] || 0) - (y[sortBy] || 0)) : out;
  }

  // Merge local (a) with remote (b). The newer per-field edit wins; ties go to remote.
  function merge(a, b) {
    if (!a) return clone(b);
    if (!b) return clone(a);
    const out = {};
    const ft = {};
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    keys.forEach((k) => {
      if (SKIP.has(k) || k === 'src' || k === 'snapshot' || UNIONS[k]) return;
      const ta = (a.ft && a.ft[k]) || 0, tb = (b.ft && b.ft[k]) || 0;
      const useA = k in a && (!(k in b) || ta > tb);
      out[k] = clone(useA ? a[k] : b[k]);
      ft[k] = Math.max(ta, tb);
      if (useA) ft['@a:' + k] = 1;
    });
    // provenance follows whichever side won the field
    const src = {};
    const sa = a.src || {}, sb = b.src || {};
    new Set(Object.keys(sa).concat(Object.keys(sb))).forEach((k) => { src[k] = ft['@a:' + k] ? (sa[k] || sb[k]) : (sb[k] || sa[k]); });
    Object.keys(ft).forEach((k) => { if (k.startsWith('@a:')) delete ft[k]; });
    out.src = src;
    Object.keys(UNIONS).forEach((k) => { if (k in a || k in b) out[k] = union(a[k], b[k], UNIONS[k], k === 'history' ? 'at' : null); });
    if (a.snapshot || b.snapshot) out.snapshot = Object.assign({}, b.snapshot, a.snapshot, { captures: union((a.snapshot || {}).captures, (b.snapshot || {}).captures, capKey, 'at') });
    out.ft = ft;
    out.rev = b.rev || 0;
    return out;
  }

  function create(opts) {
    const transport = opts.transport;
    const now = opts.now || (() => Date.now());
    const store = opts.store;               // { get() -> array, set(array) }  the app's live list
    const persist = opts.persist || {};     // { load() -> {shadow, dirty}, save({shadow, dirty}) }
    const onChange = opts.onChange || (() => {});
    const onStatus = opts.onStatus || (() => {});
    const MAX_TRIES = 6;

    const saved = (persist.load && persist.load()) || {};
    const shadow = new Map(Object.entries(saved.shadow || {}));
    const dirty = new Set(saved.dirty || []);
    let flushing = null, again = false, off = null;

    const persistState = () => { if (persist.save) persist.save({ shadow: Object.fromEntries(shadow), dirty: [...dirty] }); };
    const byId = (id) => store.get().find((r) => r.id === id);
    const replace = (rec) => {
      const list = store.get();
      const i = list.findIndex((r) => r.id === rec.id);
      if (i >= 0) list[i] = rec; else list.unshift(rec);
      store.set(list);
    };

    // stamp changed fields, mark dirty. Call after any local mutation.
    function changed() {
      const t = now();
      store.get().forEach((r) => {
        const base = shadow.get(r.id);
        if (!base) { // brand new locally
          r.ft = r.ft || {};
          Object.keys(r).forEach((k) => { if (!SKIP.has(k) && !r.ft[k]) r.ft[k] = r.createdAt || t; });
          if (!dirty.has(r.id)) dirty.add(r.id);
          return;
        }
        r.ft = r.ft || {};
        let d = false;
        Object.keys(r).concat(Object.keys(base)).forEach((k) => {
          if (SKIP.has(k)) return;
          if (!same(r[k], base[k])) { d = true; if (!UNIONS[k] && k !== 'snapshot' && k !== 'src') r.ft[k] = t; }
        });
        if (d) dirty.add(r.id);
      });
      persistState();
      flush();
    }

    function adoptRemote(remote) {
      const local = byId(remote.id);
      const prevShadow = shadow.get(remote.id);
      let rec;
      if (local && dirty.has(remote.id)) rec = merge(local, remote);     // keep unsent local edits on top
      else if (local && prevShadow && (remote.rev || 0) <= (prevShadow.rev || 0)) return; // stale or own echo
      else rec = clone(remote);
      shadow.set(remote.id, clone(remote));
      replace(rec);
      return rec;
    }

    async function pushOne(id) {
      for (let tries = 0; tries < MAX_TRIES; tries++) {
        const rec = byId(id);
        if (!rec) { dirty.delete(id); return; }
        const base = shadow.get(id);
        const sent = clone(rec); // snapshot: the live object may be edited while the request is in flight
        const res = await transport.upsert(sent, base ? base.rev || 0 : 0);
        if (res.ok) {
          shadow.set(id, clone(res.record));
          const cur = byId(id);
          // keep any edits made while the request was in flight
          const inflightEdit = cur && !same(stripMeta(cur), stripMeta(sent));
          replace(inflightEdit ? Object.assign({}, cur, { rev: res.record.rev }) : clone(res.record));
          if (inflightEdit) { dirty.add(id); again = true; } else dirty.delete(id);
          return;
        }
        if (res.duplicate) { // same job already saved from another device: fold this one into it
          const keep = res.duplicate;
          const mine = byId(id);
          store.set(store.get().filter((r) => r.id !== id));
          dirty.delete(id); shadow.delete(id);
          shadow.set(keep.id, clone(keep));
          const existing = byId(keep.id);
          // remote wins every field except those it has empty; unions (history, captures) combine
          const m0 = Object.assign({}, existing || mine, { id: keep.id });
          m0.ft = {};
          Object.keys(m0).forEach((k) => { const kv = keep[k]; m0.ft[k] = (kv === '' || kv == null) && m0[k] !== '' && m0[k] != null ? now() : 0; });
          replace(merge(m0, keep));
          dirty.add(keep.id);
          again = true;
          return;
        }
        if (res.conflict) { // somebody else changed it: merge and retry
          const merged = merge(byId(id), res.record);
          shadow.set(id, clone(res.record));
          replace(merged);
          continue;
        }
        throw new Error(res.error || 'push failed');
      }
      throw new Error('too many conflicts');
    }
    const stripMeta = (r) => { const o = Object.assign({}, r); delete o.rev; delete o.ft; return o; };

    async function flush() {
      if (flushing) { again = true; return flushing; }
      flushing = (async () => {
        await null; // guarantees `finally` runs after `flushing` is assigned
        try {
          do {
            again = false;
            for (const id of [...dirty]) { await pushOne(id); persistState(); onChange(); }
          } while (again || dirty.size);
          onStatus({ state: 'synced', pending: 0, at: now() });
        } catch (e) {
          onStatus({ state: 'offline', pending: dirty.size, error: String(e && e.message || e) });
        } finally { flushing = null; persistState(); }
      })();
      return flushing;
    }

    async function pull() {
      const remote = await transport.list();
      const ids = new Set();
      remote.forEach((r) => { ids.add(r.id); adoptRemote(r); });
      // records we have that the server has never seen (created offline) get pushed
      store.get().forEach((r) => { if (!shadow.has(r.id)) dirty.add(r.id); });
      persistState(); onChange();
      return flush();
    }

    function start() {
      if (transport.subscribe) off = transport.subscribe((r) => { if (adoptRemote(r)) { persistState(); if (opts.afterRemote) opts.afterRemote(); onChange(); } });
    }
    function stop() { if (off) off(); off = null; }

    return { changed, flush, pull, start, stop, pending: () => dirty.size, _shadow: shadow, _dirty: dirty };
  }

  const api = { create, merge, clone };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SyncCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
