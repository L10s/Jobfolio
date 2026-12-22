const L = require('../lib.js');
const assert = require('assert');
const now = new Date(2026, 11, 22, 18, 0).getTime(), today = now - 3600e3, yday = now - 30 * 3600e3;
const jobs = [
  { id: 'a', status: 'applied', appliedAt: today, appliedBy: 'claude', source: 'Naukri' },
  { id: 'b', status: 'applied', appliedAt: String(today), source: 'LinkedIn' },
  { id: 'c', status: 'applied', appliedAt: yday, source: 'Indeed' },                       // yesterday: not counted
  { id: 'd', status: 'ready', lane: 'auto', source: 'Naukri' },
  { id: 'e', status: 'ready', lane: 'you', source: 'Indeed', earlyBird: '2026-12-23' },     // due soon
  { id: 'f', status: 'new', source: 'Company website', deadline: '2027-01-30' },            // unset lane = you
  { id: 'g', status: 'not_interested', lane: 'auto' },                                      // skipped
  { id: 'h', status: 'ready', lane: 'auto', archived: true },                               // skipped
  { id: 'i', status: 'interview_scheduled', history: [{ t: 'status', s: 'applied', at: today }] }, // applied today, moved on
];
const s = L.dailyStats(jobs, now, 10, 20);
assert.strictEqual(s.applied, 3);
assert.strictEqual(s.byClaude, 1);
assert.strictEqual(s.auto, 1);
assert.strictEqual(s.you, 2);
assert.strictEqual(s.dueSoon, 1);
assert.deepStrictEqual(s.sites, { LinkedIn: 1, Naukri: 2, Indeed: 1, Other: 2 });
assert.strictEqual(L.laneOf(jobs[0]), null);
assert.strictEqual(L.siteOf({ applyOn: 'naukri.com' }), 'Naukri');
console.log('daily ok');
