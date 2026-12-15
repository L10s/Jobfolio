const L = require('../lib.js'); const assert = require('assert');
const T = [
  ['Naukri <info@naukri.com>', 'You have successfully applied for Network Security Engineer at Acme Corp', 'Hi Elton, you applied on Naukri', 'applied', 'Naukri', 'Acme Corp', 'Network Security Engineer'],
  ['LinkedIn <jobs-noreply@linkedin.com>', 'Elton, your application was sent to Zenith Labs', 'Your application was sent to Zenith Labs.', 'applied', 'LinkedIn', 'Zenith Labs', ''],
  ['Indeed <no-reply@indeed.com>', 'Indeed Application: L2 Firewall Engineer', 'Your application has been submitted', 'applied', 'Indeed', '', 'L2 Firewall Engineer'],
  ['Orbit Careers <jobs@orbitnetworks.com>', 'Thank you for applying to Orbit Networks', 'We have received your application for the L2 Firewall Engineer position', 'applied', 'Company website', 'Orbit Networks', 'L2 Firewall Engineer'],
  ['Naukri <alerts@naukri.com>', '25 new jobs for you', 'Jobs matching your profile', 'alert', 'Naukri', '', ''],
  ['HR <hr@helix.com>', 'Interview invitation - Azure Support Lead', 'We would like to schedule a call with you', 'interview', 'Company website', 'Helix', 'Azure Support Lead'],
  ['Priya <priya@gmail.com>', 'Lunch tomorrow?', 'Unfortunately I cannot', '', 'Other', null, null],
  ['Talent <noreply@greenhouse.io>', 'Update on your application at Foo Labs', 'Unfortunately we are not moving forward with your application', 'rejected', 'Company website', 'Foo Labs', ''],
  ['Indeed <no-reply@indeed.com>', 'Your application was viewed', 'Employer viewed your application', 'viewed', 'Indeed', null, null],
  ['Amazon <orders@amazon.in>', 'Your order has shipped', 'Thank you for shopping', '', 'Company website', null, null],
];
let n = 0;
for (const [f, s, b, kind, src, co, role] of T) {
  const c = L.classifyMail(f, s, b); assert.strictEqual(c.kind, kind, s + ' kind'); assert.strictEqual(c.platform.source, src, s + ' source');
  if (co !== null) { const p = L.parseMailJob(f, s, b); assert.strictEqual(p.company, co, s + ' company'); assert.strictEqual(p.role, role, s + ' role'); }
  n++;
}
const jobs = [{ id: 'a', company: 'Orbit Networks', role: 'L2 Firewall Engineer', updatedAt: 1 }, { id: 'b', company: 'Zenith Labs', role: 'Cloud Support', updatedAt: 1 }];
assert.strictEqual(L.matchMailJob(jobs, { from: 'x@y.com' }, { company: 'Zenith Labs', role: '' }).id, 'b');
assert.strictEqual(L.matchMailJob(jobs, { from: 'x@indeed.com' }, { company: '', role: 'L2 Firewall Engineer' }).id, 'a');
assert.strictEqual(L.matchMailJob(jobs, { from: 'x@y.com' }, { company: 'Nobody', role: '' }), null);
console.log('mail tests passed:', n + 3);
