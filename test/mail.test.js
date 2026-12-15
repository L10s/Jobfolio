// Email scan regression cases, taken from real portal/ATS mail formats. Run: node test/mail.test.js
const assert = require('assert');
const L = require('../lib.js');

const cases = [
  ['crowdstrike@myworkday.com', 'CrowdStrike Job Application Confirmation', 'We have received your job application for Engineer II - Virtualization (Shift 8AM - 5PM IST) (Remote, IND) and are delighted', 'applied', 'Crowdstrike', 'Engineer II - Virtualization'],
  ['crowdstrike@myworkday.com', 'Update on Your Recent CrowdStrike Job Application', 'Although we have decided to move forward with other candidates for R30168 - Engineer II - Virtualization', 'rejected', 'Crowdstrike', 'Engineer II - Virtualization'],
  ['qualcomm@myworkday.com', 'Successfully submitted application for Elton Shalin', 'We have received your application for the position Hypervisor - Sr Engineer - 3099270 . Our team', 'applied', 'Qualcomm', 'Hypervisor - Sr Engineer'],
  ['NetApp Global Talent Acquisition <donotreply@successfactors.com>', 'NetApp has your application!', 'Thank you for applying to: Technical Support Engineer, Req Id #136880.', 'applied', 'NetApp', 'Technical Support Engineer'],
  ['Wipro Notifications <notifications@broadcast.wipro.com>', 'Update on Your Application for 203365 - DEVOPS ENGINEER L3', 'Thank you for your interest in the DEVOPS ENGINEER L3 position at Wipro. We regret to inform you', 'rejected', 'Wipro', 'DEVOPS ENGINEER L3'],
  ['LinkedIn <jobs-noreply@linkedin.com>', 'Your application to Palo alto Tac Engineer at Tata Consultancy Services', 'Your application was sent to Tata Consultancy Services', 'applied', 'Tata Consultancy Services', 'Palo alto Tac Engineer'],
  ['Naukri <info@naukri.com>', 'You applied for 6 jobs on 10 Dec', '| Your applications were sent, Good luck! | Applied on December 10, 2026 | Security Engineer | ERNST YOUNG LLP | Track applications | Similar jobs for you |', 'applied', 'ERNST YOUNG LLP', 'Security Engineer'],
];
for (const [from, subj, body, kind, company, role] of cases) {
  assert.strictEqual(L.classifyMail(from, subj, body).kind, kind, subj);
  const p = L.parseMailJob(from, subj, body);
  assert.strictEqual(p.company, company, subj);
  assert.strictEqual(p.role, role, subj);
}
assert.strictEqual(L.classifyMail('Naukri <naukrialerts@jobs.naukri.com>', 'Elton, check out jobs applied by other Palo Alto TAC Engineer', '').kind, 'alert');

const html = '<table><tr><td>Applied on December 10, 2026</td></tr><tr><td><a>Security Engineer</a></td></tr><tr><td>ERNST YOUNG LLP</td></tr><tr><td>Track applications</td></tr></table>';
const t = L.extractText({ mimeType: 'text/html', body: { data: Buffer.from(html).toString('base64url') } });
assert.deepStrictEqual([L.parseMailJob('info@naukri.com', 'You applied for 1 job', t).company, L.parseMailJob('info@naukri.com', 'x', t).role], ['ERNST YOUNG LLP', 'Security Engineer']);
// review newsletters are not applications or interviews
assert.strictEqual(L.classifyMail('AmbitionBox <reviews@ambitionbox.com>', 'You applied to Kedge systems - see what employees have to say!', 'Check out salaries and interview questions').kind, 'alert');
// LinkedIn feed captures carry no post id, so they must not share a dedupe key
assert.strictEqual(L.linkKey('https://www.linkedin.com/feed/#jf-2w2uqj'), '');
assert.strictEqual(L.linkKey('https://www.linkedin.com/jobs/view/1234567'), 'li-job:1234567');
// 'X is Hiring | Role' and 'Hiring | Role | Budget' post headlines
let p = L.extractProfile({ text: 'Shivam\n1w\nVMware is Hiring | Technical Support Engineer\n📍 Location: Bengaluru' });
assert.deepStrictEqual([p.company, p.role], ['VMware', 'Technical Support Engineer']);
p = L.extractProfile({ text: '🚨 Hiring | Windows Server Engineer (L3) | Up to ₹24 LPA\nNexEra Talent Pvt. Ltd. is hiring. Send your CV to himanshu@nexeratalent.com' });
assert.deepStrictEqual([p.role, p.email], ['Windows Server Engineer (L3)', 'himanshu@nexeratalent.com']);
console.log('mail tests passed');
