const SC = require('../sync-core.js');
const assert = require('assert');
let clock = 1000; const now = () => ++clock;

// Fake server with the same semantics as the SQL: rev check, unique link_key, realtime fan-out.
function Server() {
  const rows = new Map(); const subs = new Set(); let down = false;
  const pub = (r) => subs.forEach((f) => f !== r._from && f.cb(JSON.parse(JSON.stringify(r))));
  return {
    rows, setDown(v) { down = v; },
    transport(name) {
      const me = { cb: null };
      return {
        async list() { if (down) throw new Error('offline'); return [...rows.values()].map((r) => JSON.parse(JSON.stringify(r))); },
        async upsert(rec, expected) {
          if (down) throw new Error('offline');
          const cur = rows.get(rec.id);
          if (!cur) {
            if (expected) return { ok: false, error: 'gone' };
            const dup = rec.linkKey && [...rows.values()].find((r) => r.linkKey === rec.linkKey);
            if (dup) return { ok: false, duplicate: JSON.parse(JSON.stringify(dup)) };
          } else if (cur.rev !== expected) return { ok: false, conflict: true, record: JSON.parse(JSON.stringify(cur)) };
          const saved = Object.assign({}, rec, { rev: (cur ? cur.rev : 0) + 1 });
          rows.set(rec.id, saved);
          const copy = JSON.parse(JSON.stringify(saved));
          subs.forEach((s) => { if (s !== me) s.cb(JSON.parse(JSON.stringify(saved))); });
          return { ok: true, record: copy };
        },
        subscribe(cb) { me.cb = cb; subs.add(me); return () => subs.delete(me); },
      };
    },
  };
}
function Client(server) {
  let list = []; let saved = {};
  const c = SC.create({ transport: server.transport(), now, store: { get: () => list, set: (l) => { list = l; } }, persist: { load: () => saved, save: (s) => { saved = JSON.parse(JSON.stringify(s)); } } });
  return { list: () => list, core: c, add(r) { list.unshift(r); c.changed(); }, mutate(id, fn) { fn(list.find((x) => x.id === id)); c.changed(); } };
}
const job = (id, extra) => Object.assign({ id, createdAt: 1, status: 'new', company: '', role: 'Eng', notes: '', archived: false, history: [], src: {}, snapshot: { captures: [] }, seen: [] }, extra);
const tick = () => new Promise((r) => setTimeout(r, 5));
(async () => {
  let n = 0; const t = (name, fn) => fn().then(() => console.log('PASS', name)).catch((e) => { console.log('FAIL', name, e.message); process.exitCode = 1; });

  await t('create on phone appears on laptop via pull', async () => {
    const s = Server(); const a = Client(s), b = Client(s);
    a.add(job('j1', { company: 'Acme' })); await a.core.flush();
    await b.core.pull();
    assert.equal(b.list().length, 1); assert.equal(b.list()[0].company, 'Acme');
  });
  await t('realtime push reaches other device', async () => {
    const s = Server(); const a = Client(s), b = Client(s); b.core.start();
    a.add(job('j2')); await a.core.flush(); await tick();
    assert.equal(b.list().length, 1);
  });
  await t('concurrent edits to different fields both survive', async () => {
    const s = Server(); const a = Client(s), b = Client(s);
    a.add(job('j3')); await a.core.flush(); await b.core.pull();
    s.setDown(true);
    a.mutate('j3', (j) => { j.notes = 'called HR'; }); b.mutate('j3', (j) => { j.status = 'applied'; });
    await a.core.flush(); await b.core.flush();
    s.setDown(false);
    await a.core.flush(); await b.core.flush(); await a.core.pull(); await b.core.pull();
    for (const c of [a, b]) { const j = c.list()[0]; assert.equal(j.notes, 'called HR'); assert.equal(j.status, 'applied'); }
    assert.equal(s.rows.get('j3').notes, 'called HR'); assert.equal(s.rows.get('j3').status, 'applied');
  });
  await t('same field: newer edit wins, older does not overwrite', async () => {
    const s = Server(); const a = Client(s), b = Client(s);
    a.add(job('j4')); await a.core.flush(); await b.core.pull();
    s.setDown(true);
    a.mutate('j4', (j) => { j.status = 'interested'; });
    b.mutate('j4', (j) => { j.status = 'applied'; });   // later
    s.setDown(false);
    await b.core.flush(); await a.core.flush(); await a.core.pull();
    assert.equal(s.rows.get('j4').status, 'applied'); assert.equal(a.list()[0].status, 'applied');
  });
  await t('history from both devices is kept, none dropped', async () => {
    const s = Server(); const a = Client(s), b = Client(s);
    a.add(job('j5')); await a.core.flush(); await b.core.pull();
    s.setDown(true);
    a.mutate('j5', (j) => { j.history.push({ t: 'event', label: 'Draft created', note: '', at: now() }); });
    b.mutate('j5', (j) => { j.history.push({ t: 'event', label: 'Followed up', note: '', at: now() }); });
    s.setDown(false);
    await a.core.flush(); await b.core.flush(); await a.core.pull();
    assert.deepEqual(s.rows.get('j5').history.map((h) => h.label).sort(), ['Draft created', 'Followed up']);
  });
  await t('offline create is queued then synced', async () => {
    const s = Server(); const a = Client(s);
    s.setDown(true); a.add(job('j6', { company: 'Offline Co' })); await a.core.flush();
    assert.equal(a.core.pending(), 1); assert.equal(s.rows.size, 0);
    s.setDown(false); await a.core.flush();
    assert.equal(a.core.pending(), 0); assert.equal(s.rows.get('j6').company, 'Offline Co');
  });
  await t('outbox survives app restart', async () => {
    const s = Server(); let list = []; let saved = {};
    const mk = () => SC.create({ transport: s.transport(), now, store: { get: () => list, set: (l) => { list = l; } }, persist: { load: () => saved, save: (x) => { saved = JSON.parse(JSON.stringify(x)); } } });
    let c = mk(); s.setDown(true); list.unshift(job('j7')); c.changed(); await c.flush();
    c = mk(); s.setDown(false); await c.flush();
    assert.ok(s.rows.has('j7'));
  });
  await t('same job shared from two devices is folded, not duplicated', async () => {
    const s = Server(); const a = Client(s), b = Client(s);
    a.add(job('ja', { linkKey: 'li:123', company: 'Acme' })); await a.core.flush();
    b.add(job('jb', { linkKey: 'li:123', notes: 'from laptop' })); await b.core.flush();
    assert.equal(s.rows.size, 1); assert.equal(b.list().length, 1); assert.equal(b.list()[0].id, 'ja');
    await b.core.flush();
    assert.equal(s.rows.get('ja').notes, 'from laptop'); assert.equal(s.rows.get('ja').company, 'Acme');
  });
  await t('archive and un-archive sync, nothing deleted', async () => {
    const s = Server(); const a = Client(s), b = Client(s);
    a.add(job('j8')); await a.core.flush(); await b.core.pull();
    a.mutate('j8', (j) => { j.archived = true; }); await a.core.flush(); await b.core.pull();
    assert.equal(b.list()[0].archived, true);
    b.mutate('j8', (j) => { j.archived = false; }); await b.core.flush(); await a.core.pull();
    assert.equal(a.list()[0].archived, false); assert.equal(s.rows.size, 1);
  });
  await t('edit during in-flight push is not lost', async () => {
    const s = Server(); const a = Client(s);
    a.add(job('j9')); await a.core.flush();
    a.mutate('j9', (j) => { j.notes = 'first'; });
    a.mutate('j9', (j) => { j.notes = 'second'; });
    await a.core.flush(); await tick(); await a.core.flush();
    assert.equal(s.rows.get('j9').notes, 'second');
  });
  await t('edit made while the request is in flight is kept and sent next', async () => {
    const s = Server(); let list = []; let saved = {};
    const inner = s.transport(); let hook = null;
    const tr = Object.assign({}, inner, { async upsert(rec, e) { if (hook) { hook(); hook = null; } return inner.upsert(rec, e); } });
    const c = SC.create({ transport: tr, now, store: { get: () => list, set: (l) => { list = l; } }, persist: { load: () => saved, save: (x) => { saved = x; } } });
    list.unshift(job('jf')); c.changed(); await c.flush();
    hook = () => { list[0].notes = 'typed during send'; };       // same live object, mutated mid-request
    list[0].status = 'applied'; c.changed();
    await tick(); await c.flush(); c.changed(); await c.flush(); await tick(); await c.flush();
    assert.equal(s.rows.get('jf').status, 'applied'); assert.equal(s.rows.get('jf').notes, 'typed during send');
  });
  await t('server-side enrichment never overwrites a newer manual edit', async () => {
    const s = Server(); const a = Client(s);
    a.add(job('j10', { company: '' })); await a.core.flush();
    s.setDown(true); a.mutate('j10', (j) => { j.company = 'Typed By Me'; }); // offline manual edit
    const enriched = JSON.parse(JSON.stringify(s.rows.get('j10')));
    enriched.company = 'Guessed Co'; enriched.ft.company = 5; enriched.rev++; s.rows.set('j10', enriched); // older timestamp
    s.setDown(false); await a.core.flush();
    assert.equal(s.rows.get('j10').company, 'Typed By Me');
  });
  await t('merge() is stable and idempotent', async () => {
    const x = job('m', { notes: 'a', ft: { notes: 5 }, rev: 2 }), y = job('m', { notes: 'b', ft: { notes: 9 }, rev: 3 });
    const m1 = SC.merge(x, y), m2 = SC.merge(m1, y);
    assert.equal(m1.notes, 'b'); assert.deepEqual(m2.notes, 'b'); assert.equal(m1.rev, 3);
  });
})();
