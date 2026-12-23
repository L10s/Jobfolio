/* Jobfolio core logic: pure functions, no DOM. Works in browser and Node. */
(function (root) {
  'use strict';

  // ---------- statuses ----------
  const STATUSES = [
    { id: 'new', label: 'New' },
    { id: 'interested', label: 'Interested' },
    { id: 'ready', label: 'Ready to Apply' },
    { id: 'applied', label: 'Applied' },
    { id: 'hr_contacted', label: 'HR Contacted' },
    { id: 'interview_scheduled', label: 'Interview Scheduled' },
    { id: 'interview_completed', label: 'Interview Completed' },
    { id: 'offer', label: 'Offer Received' },
    { id: 'rejected', label: 'Rejected' },
    { id: 'on_hold', label: 'On Hold' },
    { id: 'withdrawn', label: 'Withdrawn' },
    { id: 'not_interested', label: 'Not Interested' },
  ];
  const INBOX_STATUSES = ['new', 'interested', 'ready', 'on_hold', 'not_interested'];
  const TRACK_STATUSES = ['applied', 'hr_contacted', 'interview_scheduled', 'interview_completed', 'offer', 'rejected', 'on_hold', 'withdrawn'];
  const LEGACY = { drafted: 'interested', replied: 'hr_contacted', interview: 'interview_scheduled' };
  const normStatus = (s) => LEGACY[s] || s;

  const RANK = { new: 0, not_interested: 0, interested: 1, ready: 1, applied: 2, on_hold: 2, hr_contacted: 3, interview_scheduled: 4, interview_completed: 5, offer: 6, rejected: 6, withdrawn: 6 };
  const CLOSED = ['offer', 'rejected', 'withdrawn'];
  const RESPONDED = ['hr_contacted', 'interview_scheduled', 'interview_completed', 'offer', 'rejected'];

  function nextStatus(cur, det) {
    if (cur === 'withdrawn') return cur;
    if (det === 'rejected') return cur === 'offer' ? cur : 'rejected';
    if (cur === 'rejected' || cur === 'offer') return cur;
    return (RANK[det] || 0) > (RANK[cur] || 0) ? det : cur;
  }

  const isSubmitted = (j) => !!j.appliedAt || ['applied', 'hr_contacted', 'interview_scheduled', 'interview_completed', 'offer', 'rejected'].includes(j.status);
  const hasResponse = (j) => RESPONDED.includes(j.status) || !!j.lastEmail;
  const isAwaiting = (j) => j.status === 'applied' && !j.lastEmail;
  const section = (j) => (j.archived ? 'archive' : isSubmitted(j) ? 'tracking' : 'inbox');

  // What still needs the user's attention before this opportunity can be applied to.
  function procIssues(j) {
    const issues = [];
    const text = ((j.snapshot && j.snapshot.captures) || []).map((c) => c.text).join(' ').replace(/https?:\/\/\S+/g, '').trim();
    if (text.length < 40 && !(j.attachments && j.attachments.length) && !j.description) issues.push('Only a link was saved. Add the post text or a screenshot.');
    if (!j.role) issues.push('Position not found');
    if (!j.email && !(j.applyVia === 'portal' && j.link)) issues.push('No recruiter email in the post');
    if (!j.skills) issues.push('No skills captured');
    return issues;
  }
  function procState(j) {
    if ((j.enrich === 'pending' || j.enrich === 'retry') && Date.now() - (j.createdAt || 0) < 20 * 60000) return { proc: 'processing', issues: [] };
    if (j.enrich === 'pending' || j.enrich === 'retry') return { proc: 'attention', issues: ['Background processing is taking longer than expected. Your item is saved. You can add the details yourself.'].concat(procIssues(j)) };
    if (j.enrich === 'failed') return { proc: 'attention', issues: ['Background processing failed. Details were kept.'].concat(procIssues(j)) };
    const issues = procIssues(j);
    if (j.enrichNote) issues.push(j.enrichNote);
    return { proc: issues.length ? 'attention' : 'ready', issues };
  }

  // ---------- helpers ----------
  const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
  const URL_RE = /https?:\/\/[^\s<>"')\]]+/g;
  const EMOJI_RE = /[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu;
  const FREE_MAIL = new Set(['gmail', 'yahoo', 'outlook', 'hotmail', 'rediffmail', 'live', 'icloud', 'proton', 'protonmail', 'aol', 'ymail']);
  const PORTALS = [
    [/linkedin\.com|lnkd\.in/i, 'LinkedIn'],
    [/naukri\.com/i, 'Naukri'],
    [/indeed\./i, 'Indeed'],
    [/foundit\.|monster/i, 'Foundit'],
    [/instahyre\.com/i, 'Instahyre'],
    [/wellfound\.com|angel\.co/i, 'Wellfound'],
    [/glassdoor\./i, 'Glassdoor'],
  ];
  const SOURCES = ['LinkedIn', 'Naukri', 'Indeed', 'Foundit', 'Instahyre', 'Wellfound', 'Glassdoor', 'Shine', 'TimesJobs', 'Apna', 'Hirist', 'Cutshort', 'Company website', 'Referral', 'WhatsApp', 'Other'];

  const uniq = (a) => Array.from(new Set(a));
  const uid = () => Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
  const rxEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const parseList = (s) => String(s || '').split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function clean(s) {
    return String(s || '')
      .replace(EMOJI_RE, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s:\-–—|•*#>]+/, '')
      .replace(/[\s:\-–—|•*.,;!]+$/, '')
      .trim();
  }

  function todayStr(d) {
    const x = d || new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
  }
  function addDays(dateStr, n) {
    const d = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
    d.setDate(d.getDate() + n);
    return todayStr(d);
  }

  // ---------- extraction ----------
  const SKILL_DICT = ['Palo Alto', 'Panorama', 'GlobalProtect', 'Prisma Access', 'Prisma Cloud', 'Cortex XSOAR', 'Cortex', 'Fortinet', 'FortiGate', 'Check Point', 'Cisco', 'Cisco ASA', 'Firepower', 'Juniper', 'SRX', 'F5', 'Citrix', 'NetScaler', 'Zscaler', 'Netskope', 'CrowdStrike', 'Splunk', 'QRadar', 'Sentinel', 'SIEM', 'SOC', 'EDR', 'XDR', 'Firewall', 'VPN', 'IPsec', 'SSL VPN', 'IDS', 'IPS', 'WAF', 'Proxy', 'DNS', 'DHCP', 'BGP', 'OSPF', 'EIGRP', 'MPLS', 'SD-WAN', 'VLAN', 'Routing', 'Switching', 'TCP/IP', 'Network Security', 'Cloud Security', 'Zero Trust', 'NAC', 'Cisco ISE', 'Wireshark', 'Packet Capture', 'VMware', 'vSphere', 'ESXi', 'vCenter', 'NSX', 'vSAN', 'Hyper-V', 'KVM', 'Virtualization', 'Nutanix', 'AWS', 'EC2', 'S3', 'VPC', 'IAM', 'Azure', 'Azure AD', 'Entra ID', 'GCP', 'Kubernetes', 'Docker', 'Terraform', 'Ansible', 'Jenkins', 'CI/CD', 'Git', 'Linux', 'Windows Server', 'Active Directory', 'PowerShell', 'Bash', 'Python', 'Java', 'JavaScript', 'TypeScript', 'React', 'Node.js', 'SQL', 'MySQL', 'PostgreSQL', 'MongoDB', 'REST API', 'Troubleshooting', 'TAC', 'ITIL', 'ServiceNow', 'Jira', 'Incident Management', 'Root Cause Analysis', 'Automation', 'Monitoring', 'Nagios', 'Zabbix', 'Prometheus', 'Grafana', 'Backup', 'Veeam', 'Disaster Recovery', 'Load Balancer', 'CCNA', 'CCNP', 'CISSP', 'CEH', 'Security+', 'PCNSA', 'PCNSE', 'PCNSP', 'AZ-104', 'AZ-500'];
  const CITIES = ['Navi Mumbai', 'New Delhi', 'Chennai', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi', 'Noida', 'Gurgaon', 'Gurugram', 'Kolkata', 'Ahmedabad', 'Kochi', 'Coimbatore', 'Thiruvananthapuram', 'Trivandrum', 'Jaipur', 'Chandigarh', 'Indore', 'Nagpur', 'Vadodara', 'Mysuru', 'Mysore', 'Visakhapatnam', 'Bhubaneswar', 'Lucknow', 'Pan India'];
  const AGENCY_RE = /\b(our client|on behalf of|client of|staffing|consultanc(?:y|ies)|recruitment (?:agency|firm|partner|consultant)|placement|manpower|talent (?:acquisition )?(?:partner|solutions)|search firm|hiring for (?:one of|a leading|our)|leading (?:mnc|multinational|company|organi[sz]ation)|confidential client|payroll of)\b/i;
  const INDEP_RE = /\b(independent (?:hr|recruiter)|freelanc\w* recruiter|hr consultant|talent consultant)\b/i;
  const NAME_STOP = /^(details|below|us|me|team|hr|number|email|mail|info|resume|cv|the|our|please|you|admin|recruiter|hiring|careers|support|contact)$/i;

  function matchSkills(text, skills) {
    return skills.filter((s) => s.length > 1 && new RegExp('(?<![A-Za-z0-9])' + rxEsc(s) + '(?![A-Za-z0-9])', 'i').test(text));
  }

  function linkKey(u) {
    if (!u) return '';
    let m;
    if ((m = u.match(/linkedin\.com\/jobs\/view\/(?:[^/?]*-)?(\d{6,})/i)) || (m = u.match(/currentJobId=(\d{6,})/i))) return 'li-job:' + m[1];
    if ((m = u.match(/activity[-:](\d{10,})/i)) || (m = u.match(/ugcPost[-:](\d{10,})/i))) return 'li-post:' + m[1];
    if (/linkedin\.com\/(?:feed|in\/[^/]+\/?$|notifications|mynetwork|search)/i.test(u) || /linkedin\.com\/?(?:[?#].*)?$/i.test(u)) return '';
    try { const x = new URL(u); return (x.host + x.pathname).replace(/\/$/, '').toLowerCase(); } catch (e) { return u.toLowerCase(); }
  }

  function parseSalaryLpa(str) {
    const s = String(str || '').toLowerCase().replace(/,/g, '');
    if (!/\d/.test(s)) return null;
    const nums = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (!nums.length) return null;
    let mult = null;
    if (/\bcr|crore/.test(s)) mult = 100;
    else if (/lpa|lakh|lac|\bl\b|\d\s?l\b/.test(s)) mult = 1;
    const monthly = /per month|\/ ?month|monthly|\bpm\b|p\.m/.test(s);
    let vals;
    if (mult) vals = nums.slice(0, 2).map((n) => n * mult);
    else if (monthly) vals = nums.slice(0, 2).map((n) => (n * 12) / 100000);
    else if (nums[0] >= 100000) vals = nums.slice(0, 2).map((n) => n / 100000);
    else return null;
    if (monthly && mult) vals = vals.map((v) => v * 12);
    return { min: Math.min(...vals), max: Math.max(...vals) };
  }

  function extractProfile(input) {
    const raw = [input.title, input.text, input.url].map((s) => String(s || '').trim()).filter(Boolean).join('\n');
    const urls = uniq((raw.match(URL_RE) || []).map((u) => u.replace(/[.,;!?]+$/, '')));
    const body = raw.replace(URL_RE, ' ');
    const emails = uniq((body.match(EMAIL_RE) || []).map((e) => e.toLowerCase()));
    const email = emails.find((e) => !/(^|[._-])(no-?reply|donotreply)/.test(e)) || emails[0] || '';
    const one = (s) => s.replace(/[ \t]+/g, ' ');
    let role = '', company = '', m;

    if ((m = body.match(/job at ([^:\n]{2,60}):[ \t]*([^\n]{3,90})/i))) { company = clean(m[1]); role = clean(m[2]); }
    if (!role && (m = body.match(/(?:^|\n)[^\n]{0,4}?(?:([A-Z][A-Za-z0-9&.'\- ]{1,40}?)[ \t]+(?:is|are)[ \t]+)?hiring[ \t]*[|:–—-][ \t]*([^\n|]{3,80})/i))) {
      const c = clean(m[2]);
      if (!/^(now|soon|alert|update|immediate)/i.test(c)) { role = c; if (m[1] && !company && !/^(we|they|our|hr|team)$/i.test(clean(m[1]))) company = clean(m[1]); }
    }
    if (!role && (m = body.match(/(?:job title|job role|position|role|designation|opening|vacancy|hiring)[ \t]*[:\-–—][ \t]*([^\n|]{3,90})/i))) role = clean(m[1]);
    if (!role && (m = body.match(/(?:we(?:'|’)re hiring|we are hiring|is hiring|are hiring|hiring for|looking for|looking to hire)[ \t]*(?:for[ \t]+)?(?:an?[ \t]+|the[ \t]+)?([^\n.!|:@]{4,80})/i))) {
      const c = clean(m[1]);
      if (!/^(candidates?|someone|people|talented|passionate|experienced|motivated|skilled|immediate|multiple|freshers?|professionals?)\b/i.test(c)) role = c;
    }
    if (!role && (m = body.match(/\bhiring[!:.\-–—]*[ \t]+(?:for[ \t]+)?(?:an?[ \t]+)?([^\n|!]{4,100})/i))) {
      const c = clean(m[1]);
      if (!/^(manager|team|process|partner|now|soon|drive|panel)\b/i.test(c)) role = c;
    }
    if (role) role = role.split(/(?<!\b(?:Sr|Jr|St|Mr|Dr))\.\s+(?=[A-Z])/)[0].replace(/[.,;]+$/, '');
    if (role) {
      const sp = role.match(/^(.*?)\s+at\s+([A-Z0-9][^–—|(]{1,50}?)\s*(?:\s[–—|-]\s.*|\s*\(.*\))?$/);
      if (sp) { role = clean(sp[1]); if (!company) { company = clean(sp[2]); CITIES.forEach((c) => { company = company.replace(new RegExp('\\s*[,\\-–—|]\\s*' + rxEsc(c) + '\\b.*$', 'i'), ''); }); } }
      if (role.length > 90) role = '';
    }
    if (role) CITIES.forEach((c) => { role = role.replace(new RegExp('\\s+(?:in|-|–|—|\\|)\\s+' + rxEsc(c) + '\\b.*$', 'i'), ''); });
    if (!company && (m = body.match(/(?:company|organi[sz]ation|employer|client)[ \t]*(?:name)?[ \t]*[:\-–—][ \t]*([^\n|,]{2,60})/i))) company = clean(m[1]);
    if (!company && (m = body.match(/(?:hiring at|join us at|opportunity at|openings? at|vacanc(?:y|ies) at|opening with|role at|position at)[ \t]+(\S[^\n.,!|:@]{1,50})/i))) {
      const c = clean(m[1]);
      if (/^[A-Z0-9]/.test(c)) company = c;
    }
    if (!company && (m = body.match(/([A-Z][A-Za-z0-9&.'\- ]{1,40}?)[ \t]+(?:is|are)[ \t]+hiring/))) {
      const c = clean(m[1]).replace(/^(hi|hello|hey|dear|team|folks|all)\b[ ,]*/i, '');
      if (c && !/^(we|they|our|you|i|hr|team|company)$/i.test(c)) company = c;
    }
    // The company is only what the post states. It is never guessed from an email domain.

    // recruiter
    let recruiterName = '';
    const nameOk = (c) => {
      const t = clean(c);
      const parts = t.split(' ');
      return t && parts.length <= 3 && parts.every((p) => /^[A-Z]/.test(p)) && !NAME_STOP.test(parts[0]) && !/@|\d/.test(t) ? t : '';
    };
    if ((m = body.match(/(?:recruiter|hr(?: name)?|contact(?: person)?|reach out to|posted by|talent acquisition|hiring manager)[ \t]*[:\-–—][ \t]*([A-Za-z][A-Za-z. ]{1,40})/i))) recruiterName = nameOk(m[1]);
    if (!recruiterName && (m = body.match(/(?:regards|thanks|thank you|cheers|best)[,!]?[ \t]*\n[ \t]*([A-Za-z][A-Za-z. ]{1,40})[ \t]*(?:\n|$)/i))) recruiterName = nameOk(m[1]);
    const phone = ((body.match(/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/) || [''])[0] || '').trim();

    // conditions
    let salary = '';
    const SAL = [
      /(?:ctc|salary|budget|package|compensation|pay)[^\n]{0,25}?[:\-–—][ \t]*((?:[^\n;|.]|\.\d){3,60})/i,
      /(?:₹|rs\.?|inr)[ \t]*\d[\d.,]*[ \t]*(?:-|to|–)?[ \t]*[\d.,]*[ \t]*(?:lpa|lakhs?|lacs?|l|k|cr|crores?)?(?:[ \t]*(?:per|\/)[ \t]*(?:annum|year|month|yr|mo))?/i,
      /\b\d{1,3}(?:\.\d+)?[ \t]*(?:-|to|–)[ \t]*\d{1,3}(?:\.\d+)?[ \t]*(?:lpa|lakhs?|lacs?)\b/i,
      /\b\d{1,3}(?:\.\d+)?[ \t]*(?:lpa|lakhs?|lacs?)\b/i,
    ];
    for (const re of SAL) { const x = body.match(re); if (x) { const v = clean(x[1] || x[0]); if (/\d/.test(v)) { salary = v; break; } } }

    let experience = '';
    const EXP = [
      /experience[^\n]{0,25}?[:\-–—]?[ \t]*(\d{1,2}(?:[ \t]*(?:-|to|–|\+)[ \t]*\d{0,2})?[ \t]*\+?[ \t]*(?:years?|yrs?))/i,
      /\b(\d{1,2}[ \t]*(?:-|to|–)[ \t]*\d{1,2}[ \t]*\+?[ \t]*(?:years?|yrs?))(?:[ \t]+of)?[ \t]+(?:relevant[ \t]+)?experience/i,
      /\b(\d{1,2}\+?[ \t]*(?:years?|yrs?))(?:[ \t]+of)?[ \t]+(?:relevant[ \t]+)?experience/i,
      /\bexp(?:erience)?[ \t]*[:\-–—]?[ \t]*(\d{1,2}[ \t]*(?:-|to|–)[ \t]*\d{1,2})/i,
    ];
    for (const re of EXP) { const x = body.match(re); if (x) { experience = clean(x[1]); break; } }

    let notice = '';
    const NOT = [
      /notice[ \t]*period[^\n]{0,15}?[:\-–—]?[ \t]*([^\n.;|]{2,60})/i,
      /((?:immediate|early)[ \t]+joiners?[^\n.;|]{0,40})/i,
      /(\d{1,3}[ \t]*(?:days?|months?)[ \t]+(?:notice|or less|max))/i,
    ];
    for (const re of NOT) { const x = body.match(re); if (x) { notice = clean(x[1]); break; } }

    const types = [];
    const c2h = /contract[- ]to[- ]hire|\bc2h\b/i.test(body);
    if (/full[- ]?time/i.test(body)) types.push('Full-time');
    if (/part[- ]?time/i.test(body)) types.push('Part-time');
    if (c2h) types.push('Contract-to-hire');
    else if (/\bcontract(?:ual)?\b/i.test(body)) types.push('Contract');
    if (/\bpermanent\b/i.test(body)) types.push('Permanent');
    if (/freelanc/i.test(body)) types.push('Freelance');
    if (/\bintern(?:ship)?\b/i.test(body)) types.push('Internship');
    const empType = types.join(', ');

    let workMode = '';
    if (/\bhybrid\b/i.test(body)) workMode = 'Hybrid';
    else if (/\bremote\b|work from home|\bwfh\b/i.test(body)) workMode = 'Remote';
    else if (/work from office|\bwfo\b|on[- ]?site|in[- ]office/i.test(body)) workMode = 'On-site';

    let location = '';
    if ((m = body.match(/(?:job location|work location|location|based (?:in|at)|city)[ \t]*[:\-–—]?[ \t]*([^\n|]{2,60})/i)) && /^[A-Z]/.test(clean(m[1])) && /[:\-–—]/.test(m[0])) location = clean(m[1]).replace(/[ \t]+(?:hybrid|remote|on-?site)$/i, '');
    if (!location) location = CITIES.filter((c) => new RegExp('\\b' + rxEsc(c) + '\\b', 'i').test(body)).slice(0, 3).join(', ');

    // skills: dictionary hits + an explicit "skills:" line
    let skills = matchSkills(body, SKILL_DICT);
    const sk = body.match(/(?:key skills|required skills|skills required|skills|technical skills|must have)[ \t]*[:\-–—][ \t]*([^\n]{3,300})/i);
    if (sk) skills = skills.concat(sk[1].split(/\.\s+(?=[A-Z0-9])/)[0].split(/[,;•·|]/).map(clean).filter((x) => x && x.length < 40));
    const seen = new Set();
    skills = skills.filter((s) => { const k = s.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 25);

    // terms & conditions
    const TERMS = /\b(bond|relocat\w*|night shifts?|rotational|shifts?|on[- ]?call|willing to|mandatory|background (?:check|verification)|work from office|wfo|travel|only candidates|laptop|joining|certification)\b/i;
    const terms = uniq(body.split(/\n+|(?<=[.!?])\s+/).map((x) => one(x).trim()).filter((x) => x.length > 8 && x.length < 160 && TERMS.test(x) && !/@/.test(x) && (x.match(/\|/g) || []).length < 2)).slice(0, 5).join('\n');

    // summary: the first few sentences with contact details removed
    let description = one(body.replace(EMAIL_RE, ' ').replace(/(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, ' ').replace(EMOJI_RE, ' ').replace(/\s*\n+\s*/g, '. ')).replace(/\.\s*\./g, '.').trim();
    if (description.length > 420) { const cut = description.slice(0, 420); const i = Math.max(cut.lastIndexOf('. '), 200); description = cut.slice(0, i + 1); }

    const link = urls.find((u) => PORTALS.some(([re]) => re.test(u))) || urls[0] || '';
    let source = '';
    for (const [re, name] of PORTALS) if (re.test(link)) { source = name; break; }
    if (!source) source = link ? 'Other' : '';

    const companyType = AGENCY_RE.test(body) ? 'agency' : INDEP_RE.test(body) ? 'independent' : company ? 'direct' : 'unknown';

    return { company, companyType, role, recruiterName, email, phone, location, workMode, empType, salary, experience, notice, skills: skills.join(', '), description, terms, source, link, linkKey: linkKey(link), raw };
  }
  const parseShare = extractProfile;

  function findDuplicate(jobs, p) {
    const nr = norm(p.role), nc = norm(p.company), head = norm(p.raw).slice(0, 300);
    return jobs.find((j) =>
      (p.linkKey && j.linkKey === p.linkKey) ||
      (p.email && nr && j.email === p.email && norm(j.role) === nr) ||
      (nc && nr && norm(j.company) === nc && norm(j.role) === nr) ||
      (head.length > 60 && (j.snapshot && j.snapshot.captures || []).some((c) => norm(c.text).slice(0, 300) === head))
    ) || null;
  }

  // ---------- resume match (keyword based) ----------
  function assessMatch(jobSkillsCsv, resumeText, profileSkillsCsv) {
    const req = parseList(jobSkillsCsv);
    const hay = (resumeText || '') + '\n' + (profileSkillsCsv || '');
    const matched = [], missing = [];
    req.forEach((s) => ((hay.trim() && matchSkills(hay, [s]).length) ? matched : missing).push(s));
    const score = req.length ? Math.round((matched.length / req.length) * 100) : null;
    const label = score === null ? 'No requirements captured' : score >= 75 ? 'Strong keyword match' : score >= 50 ? 'Partial keyword match' : 'Weak keyword match';
    const suggestions = [];
    missing.slice(0, 6).forEach((s) => suggestions.push(`The posting lists ${s}, which does not appear in your resume. Add it only if you have real experience with it.`));
    if (matched.length) suggestions.push(`Lead your email and resume summary with: ${matched.slice(0, 5).join(', ')}.`);
    return { score, label, matched, missing, suggestions, by: 'keywords' };
  }


  // ---------- shared by browser and server ----------
  const FIELD_KEYS = ['company', 'companyType', 'role', 'recruiterName', 'email', 'phone', 'location', 'workMode', 'empType', 'salary', 'experience', 'notice', 'skills', 'description', 'terms', 'source', 'link'];

  // Fill only EMPTY fields from a parsed profile. Manual edits are never overwritten.
  function applyParsed(j, p, provenance) {
    j.src = j.src || {};
    let filled = 0;
    FIELD_KEYS.forEach((k) => {
      const empty = !j[k] || (k === 'companyType' && j[k] === 'unknown');
      if (empty && p[k] && !(k === 'companyType' && p[k] === 'unknown')) { j[k] = p[k]; j.src[k] = provenance || 'posting'; filled++; }
    });
    if (p.linkKey && !j.linkKey) j.linkKey = p.linkKey;
    return filled;
  }

  const stripTags = (h) => String(h || '').replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();

  // Read a public job page (schema.org JobPosting JSON-LD, then OpenGraph, then visible text).
  function parseJobPage(html, url) {
    html = String(html || '');
    const out = { text: '', fields: {}, via: 'page' };
    const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
    const find = (n) => {
      if (!n || typeof n !== 'object') return null;
      if (Array.isArray(n)) { for (const x of n) { const r = find(x); if (r) return r; } return null; }
      const t = [].concat(n['@type'] || []);
      if (t.includes('JobPosting')) return n;
      return find(n['@graph']);
    };
    for (const b of blocks) {
      let data; try { data = JSON.parse(b.trim()); } catch (e) { continue; }
      const jp = find(data);
      if (!jp) continue;
      const loc = [].concat(jp.jobLocation || [])[0];
      const addr = loc && loc.address || {};
      const sal = jp.baseSalary && jp.baseSalary.value;
      const f = out.fields;
      f.role = jp.title || '';
      f.company = (jp.hiringOrganization && (jp.hiringOrganization.name || jp.hiringOrganization)) || '';
      if (typeof f.company !== 'string') f.company = '';
      f.location = [addr.addressLocality, addr.addressRegion].filter(Boolean).join(', ');
      f.empType = [].concat(jp.employmentType || []).join(', ').replace(/_/g, ' ').toLowerCase();
      if (jp.jobLocationType === 'TELECOMMUTE') f.workMode = 'Remote';
      if (sal && (sal.minValue || sal.value)) f.salary = [sal.minValue, sal.maxValue].filter(Boolean).join(' - ') + ' ' + (jp.baseSalary.currency || '') + (sal.unitText ? ' per ' + String(sal.unitText).toLowerCase() : '');
      f.description = stripTags(jp.description || '').slice(0, 4000);
      out.text = ['Job: ' + f.role, f.company && 'Company: ' + f.company, f.location && 'Location: ' + f.location, f.empType && 'Type: ' + f.empType, '', f.description].filter((x) => x !== false && x != null).join('\n');
      out.via = 'json-ld';
      Object.keys(f).forEach((k) => { if (!f[k]) delete f[k]; });
      return out;
    }
    const og = (n) => { const m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + n + '["\'][^>]+content=["\']([^"\']*)["\']', 'i')) || html.match(new RegExp('<meta[^>]+content=["\']([^"\']*)["\'][^>]+(?:property|name)=["\']' + n + '["\']', 'i')); return m ? stripTags(m[1]) : ''; };
    const title = og('og:title') || ((html.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').trim();
    const desc = og('og:description') || og('description');
    const body = stripTags(html).slice(0, 6000);
    const sparse = /sign in|log in|join now|authwall/i.test(body.slice(0, 400)) && body.length < 1500;
    if (!sparse && (title || desc) && (desc.length + body.length) > 200) { out.text = [title, desc, body].filter(Boolean).join('\n'); out.via = 'page-text'; }
    return out;
  }

  // ---------- email drafts ----------
  const joinList = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);
  const contactLine = (p) => [p.phone, p.linkedin].map((x) => (x || '').trim()).filter(Boolean).join(' | ');
  const coLabel = (j) => (j.company && j.company.trim()) || 'Undisclosed (HR / Recruiter)';
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';

  function greeting(job) {
    const fn = firstName(job.recruiterName);
    if (fn) return `Hello ${fn},`;
    return job.company ? `Hello ${job.company} Hiring Team,` : 'Hello,';
  }

  function buildDraft(job, profile, style) {
    const concise = style === 'concise';
    const p = profile || {};
    const hay = [job.skills, job.description, job.raw].filter(Boolean).join('\n');
    const matched = matchSkills(hay, parseList(p.skills)).slice(0, 6);
    const role = (job.role || '').trim();
    const company = (job.company || '').trim();
    const subject = role ? `Application for ${role}${p.name ? ' – ' + p.name : ''}` : `Job application${p.name ? ' – ' + p.name : ''}`;

    const paras = [greeting(job)];
    paras.push(`I'm writing to apply for the ${role ? role + ' position' : 'open position'}${company ? ' at ' + company : ' you have posted'}.`);
    const mid = [];
    if (!concise && p.summary) mid.push(p.summary.trim());
    if (matched.length) mid.push(`Your requirements around ${joinList(matched)} align closely with my hands-on experience.`);
    if (!concise && p.certs) mid.push(`I also hold ${p.certs.trim()}.`);
    if (mid.length) paras.push(mid.join(' '));
    if (!concise && p.extra) paras.push(p.extra.trim());
    paras.push(`I have attached my resume for your review and would welcome the chance to discuss how I can contribute${company ? ' to ' + company : ''}. Please let me know a convenient time to speak.`);
    const sig = ['Thanks and regards,'];
    if (p.name) sig.push(p.name);
    const c = contactLine(p);
    if (c) sig.push(c);
    paras.push(sig.join('\n'));
    return { subject, body: paras.join('\n\n') };
  }

  function buildFollowup(job, profile) {
    const p = profile || {};
    const role = (job.role || '').trim();
    const base = job.subject || (role ? `Application for ${role}` : 'Job application');
    const subject = /^re:/i.test(base) ? base : 'Re: ' + base;
    const when = new Date(job.sentAt || job.appliedAt || Date.now()).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    const sig = ['Thanks and regards,'];
    if (p.name) sig.push(p.name);
    const c = contactLine(p);
    if (c) sig.push(c);
    const lines = [greeting(job)];
    if (job.lastEmail) {
      lines.push(`Thank you for your earlier message${job.lastEmail.subject ? ' regarding "' + job.lastEmail.subject.replace(/^re:\s*/i, '') + '"' : ''}. I wanted to check on the next steps for the ${role || 'position'}${job.company ? ' at ' + job.company : ''}.`);
    } else {
      lines.push(`I wanted to follow up on my application${role ? ' for the ' + role + ' position' : ''}${job.company ? ' at ' + job.company : ''}, sent on ${when}. I remain very interested and would be glad to share any further details you need.`);
    }
    lines.push('Thank you for your time.', sig.join('\n'));
    return { subject, body: lines.join('\n\n') };
  }

  const mailtoUrl = (to, subject, body) => `mailto:${encodeURIComponent(to || '')}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;

  // ---------- reply classification ----------
  const REJECT = ['regret to inform', 'not moving forward', 'not be moving forward', 'unfortunately', 'other candidates', 'not selected', 'not shortlisted', 'will not be proceeding', 'decided not to proceed', 'position has been filled', 'no longer considering', 'not proceed with your', 'unable to take your application forward', 'not able to move forward', 'not a match for'];
  const OFFER = ['offer letter', 'pleased to offer', 'happy to offer', 'glad to offer', 'we would like to offer', 'extend an offer', 'extend you an offer'];
  const INTERVIEW = ['interview', 'schedule a call', 'schedule a discussion', 'available for a call', 'technical round', 'shortlisted', 'telephonic', 'face to face', 'face-to-face', 'video call', 'l1 round', 'l2 round', 'hr round', 'screening call', 'discuss your profile', 'call with you'];

  function classifyEmail(subject, text) {
    const t = (String(subject || '') + '\n' + String(text || '')).toLowerCase();
    const hit = (list) => list.find((k) => t.includes(k));
    let k;
    if ((k = hit(REJECT))) return { status: 'rejected', hit: k };
    if ((k = hit(OFFER))) return { status: 'offer', hit: k };
    if ((k = hit(INTERVIEW))) return { status: 'interview_scheduled', hit: k };
    return { status: 'hr_contacted', hit: '' };
  }

  // ---------- follow-up reminders ----------
  const FOLLOWUP_DAYS = 5;
  function followupDue(job, now) {
    if (CLOSED.includes(job.status)) return false;
    const n = now || Date.now();
    if (job.followUpAt) return (job.appliedAt || job.sentAt) ? todayStr(new Date(n)) >= job.followUpAt : false;
    if (job.status !== 'applied') return false;
    const base = Math.max(job.sentAt || job.appliedAt || 0, job.followedUpAt || 0);
    return !!base && n - base > FOLLOWUP_DAYS * 86400000;
  }

  // ---------- encoding / mime ----------
  function toB64(str) {
    if (typeof Buffer !== 'undefined') return Buffer.from(str, 'utf8').toString('base64');
    return btoa(unescape(encodeURIComponent(str)));
  }
  function fromB64Url(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/');
    while (s.length % 4) s += '=';
    if (typeof Buffer !== 'undefined') return Buffer.from(s, 'base64').toString('utf8');
    const bin = atob(s);
    try { return decodeURIComponent(escape(bin)); } catch (e) { return bin; }
  }
  const b64url = (ascii) => toB64(ascii).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const wrap76 = (s) => s.replace(/(.{76})/g, '$1\r\n');
  const encHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : '=?UTF-8?B?' + toB64(s) + '?=');

  function buildMime(o) {
    const h = [`To: ${o.to}`, `Subject: ${encHeader(o.subject || '')}`, 'MIME-Version: 1.0'];
    if (o.inReplyTo) h.push(`In-Reply-To: ${o.inReplyTo}`, `References: ${o.inReplyTo}`);
    const textPart = ['Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '', wrap76(toB64(o.body || ''))].join('\r\n');
    if (!o.attachment) return h.join('\r\n') + '\r\n' + textPart;
    const boundary = 'jt_' + uid();
    const a = o.attachment;
    const ascii = a.name.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
    h.push(`Content-Type: multipart/mixed; boundary="${boundary}"`);
    const attPart = [
      `Content-Type: ${a.type || 'application/octet-stream'}; name="${ascii}"`,
      `Content-Disposition: attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(a.name)}`,
      'Content-Transfer-Encoding: base64',
      '',
      wrap76(a.base64),
    ].join('\r\n');
    return h.join('\r\n') + '\r\n\r\n' + `--${boundary}\r\n${textPart}\r\n--${boundary}\r\n${attPart}\r\n--${boundary}--`;
  }

  function extractText(payload) {
    const walk = (p) => {
      let plain = '', html = '';
      if (p.mimeType === 'text/plain' && p.body && p.body.data) plain += fromB64Url(p.body.data);
      else if (p.mimeType === 'text/html' && p.body && p.body.data) html += fromB64Url(p.body.data);
      (p.parts || []).forEach((c) => { const r = walk(c); plain += r.plain; html += r.html; });
      return { plain, html };
    };
    if (!payload) return '';
    const r = walk(payload);
    const t = r.plain.trim() ? r.plain : r.html.replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<\/?(?:td|th|tr|table|div|p|br|li|h[1-6])\b[^>]*>/gi, ' | ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
    return t.replace(/\s+/g, ' ').replace(/(?:\s*\|\s*)+/g, ' | ').trim().slice(0, 4000);
  }

  function domainOf(email) {
    const host = (String(email).split('@')[1] || '').toLowerCase();
    const name = host.split('.')[0];
    return !host || FREE_MAIL.has(name) ? '' : host;
  }


  // ---------- inbox scanning: which portal sent a job email, and what it means ----------
  const MAIL_PORTALS = [
    [/(^|\.)naukri\.com$|naukri/i, 'Naukri'], [/linkedin\.com$/i, 'LinkedIn'], [/(^|\.)indeed\.(com|co\.in|in)$|indeed/i, 'Indeed'],
    [/foundit\.|monsterindia|monster\./i, 'Foundit'], [/instahyre/i, 'Instahyre'], [/wellfound|angel\.co/i, 'Wellfound'], [/glassdoor/i, 'Glassdoor'],
    [/shine\.com/i, 'Shine'], [/timesjobs/i, 'TimesJobs'], [/apna\.co/i, 'Apna'], [/hirist/i, 'Hirist'], [/cutshort/i, 'Cutshort'],
    [/iimjobs|hirect|internshala|freshersworld/i, 'Other job portal'],
  ];
  const MAIL_ATS = /greenhouse\.io|lever\.co|myworkday|workday\.com|smartrecruiters|icims|ashbyhq|taleo|successfactors|zohorecruit|zoho\.com|bamboohr|jobvite|recruitee|breezy\.hr|workable|oraclecloud|peoplestrong|keka\.com/i;
  const FREE_ML = /^(gmail|googlemail|yahoo|ymail|outlook|hotmail|live|rediffmail|icloud|proton|protonmail)\./i;

  function fromParts(from) {
    const m = String(from || '').match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
    const addr = (m ? m[2] : String(from || '')).trim().toLowerCase();
    return { name: m ? m[1].trim() : '', addr, domain: addr.split('@')[1] || '' };
  }
  function platformOf(from) {
    const f = fromParts(from);
    for (const [re, name] of MAIL_PORTALS) if (re.test(f.domain)) return { source: name, portal: true, ats: false, ...f };
    if (MAIL_ATS.test(f.domain)) return { source: 'Company website', portal: false, ats: true, ...f };
    if (f.domain && !FREE_ML.test(f.domain)) return { source: 'Company website', portal: false, ats: false, ...f };
    return { source: 'Other', portal: false, ats: false, ...f };
  }

  const M_APPLIED = /(your applications? (?:was|were|has been|have been|is)? ?(?:sent|submitted|received|successfully)|you applied for \d+ jobs?|received your (?:job )?application|successfully submitted (?:your )?application|has your application|application (?:sent|submitted|received)|thank(?:s| you) for (?:applying|your application|your interest)|you(?:'ve| have) (?:successfully )?applied|successfully applied|we(?:'ve| have) received your application|application confirmation|indeed application)/i;
  const M_VIEWED = /(viewed your (?:application|profile)|application (?:was )?viewed|recruiter (?:viewed|has viewed)|your application is being reviewed|under review|resume (?:was )?viewed)/i;
  const M_ALERT = /(job alert|jobs? for you|recommended jobs?|jobs? you may|new jobs? (?:for|matching|in)|jobs? matching|similar jobs?|top jobs?|hiring now|apply now to|\d+ new jobs?|people also applied|jobs applied by other|profile (?:strength|views? this week)|complete your profile|newsletter|webinar)/i;
  const M_JOBSUBJ = /(applic|appl(?:y|ied|ying)|interview|candidate|candidature|position|opening|vacancy|shortlist|offer letter|job offer|your profile|recruit|hiring)/i;

  // -> { kind: 'applied'|'viewed'|'interview'|'offer'|'rejected'|'alert'|'', status, platform, ... } ; '' means not job related
  function classifyMail(from, subject, text) {
    const pf = platformOf(from);
    const subj = String(subject || ''), body = String(text || '');
    const all = subj + '\n' + body;
    const known = pf.portal || pf.ats;
    if (/mailer-daemon|postmaster/i.test(pf.addr)) return { kind: '', platform: pf };
    if (/ambitionbox\.com$/i.test(pf.domain) || /reviews? (?:&|and) salaries|see what employees|companies you applied to/i.test(subj)) return { kind: 'alert', platform: pf };
    if (M_ALERT.test(subj) && !M_APPLIED.test(subj)) return { kind: 'alert', platform: pf };
    const jobish = known || M_JOBSUBJ.test(subj);
    if (!jobish) return { kind: '', platform: pf };
    const lc = all.toLowerCase().replace(/interview (?:questions|experiences?|tips|preparation)/g, ' ');
    const hit = (list) => list.find((k) => lc.includes(k));
    if (hit(REJECT) && (known || M_JOBSUBJ.test(subj))) return { kind: 'rejected', status: 'rejected', platform: pf };
    if (hit(OFFER)) return { kind: 'offer', status: 'offer', platform: pf };
    if (hit(INTERVIEW) && !M_APPLIED.test(subj) && !(M_ALERT.test(all) && !/interview/i.test(subj))) return { kind: 'interview', status: 'interview_scheduled', platform: pf };
    if (M_APPLIED.test(all)) return { kind: 'applied', status: 'applied', platform: pf };
    if (M_VIEWED.test(all)) return { kind: 'viewed', status: '', platform: pf };
    if (known) return { kind: 'alert', platform: pf };
    return { kind: '', platform: pf };
  }

  // Pull a company and role out of an application email. Anything not clearly stated stays empty.
  function parseMailJob(from, subject, text) {
    const pf = platformOf(from);
    const segs = [String(subject || '')].concat(String(text || '').split(/\n+|\s*\|\s*|(?<=[.!?])\s+/)).map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 60);
    const clean = (x) => String(x || '').replace(/&nbsp;|&#160;/gi, ' ').replace(/&amp;/gi, '&').replace(/^\s*the\s+/i, '').replace(/\s+(?:on|via|through|has|was|is|we|and|our)\b.*$/i, '').replace(/^[\s"'“]+|[\s"'”.,:;!|-]+$/g, '').trim();
    const ok = (x) => x && x.length >= 2 && x.length <= 70 && !/^(your|this|the|our|a|an|us|you|it)$/i.test(x) && !/@|https?:/.test(x);
    const first = (res, group) => { for (const seg of segs) for (const re of res) { const m = seg.match(re); if (m && ok(clean(m[group]))) return m; } return null; };
    let role = '', company = '', m;
    const nk = pf.source === 'Naukri' && String(text || '').match(/Applied on [A-Z][a-z]+ \d{1,2}, \d{4}\s*\|?\s*([^|]{3,80}?)\s*\|\s*([^|]{2,60}?)\s*\|/);
    if (nk && !/track applications/i.test(nk[1] + nk[2])) { role = clean(nk[1]); company = clean(nk[2]); }
    if ((m = first([/Indeed Application:\s*(.{3,80})$/i], 1))) role = clean(m[1]);
    if ((m = first([/(?:applied|application)\s+(?:for|to)\s+(?:the\s+)?(?:position of\s+|role of\s+)?(.{3,70}?)\s+(?:at|with|@)\s+([A-Z0-9][\w&.' -]{1,50})/, /(?:position|role)\s+of\s+(.{3,70}?)\s+(?:at|with)\s+([A-Z0-9][\w&.' -]{1,50})/i], 2))) { role = role || clean(m[1]); company = company || clean(m[2]); }
    if (!company && (m = first([/application\s+(?:was\s+)?(?:sent|submitted)\s+to\s+([A-Z0-9][\w&.' -]{1,50})/, /thank(?:s| you) for applying\s+(?:to|at|with)\s+([A-Z0-9][\w&.' -]{1,50})/i, /application\s+(?:at|to|with)\s+([A-Z0-9][\w&.' -]{1,50})/, /(?:interview|offer|opportunity)\s+(?:at|with)\s+([A-Z0-9][\w&.' -]{1,50})/], 1))) company = clean(m[1]);
    if (!role && (m = first([
      /your (?:job )?application for (?:the\s+)?(?:(?:position|role)(?: of)?\s+)?(?:[A-Z]?\d{4,}\s*[-–]\s*)?(.{3,70}?)(?:\s+(?:position|role|opening)\b|\s*[-–]\s*\d{4,}|\s*\(|\s+and\b|\s+at\b|\s*[.,]|\s*$)/i,
      /thank(?:s| you) for applying (?:to|for):\s*(.{3,70}?)(?:,|\s+req\b|\.|$)/i,
      /other candidates for (?:[A-Z]?\d{4,}\s*[-–]\s*)?(.{3,70}?)(?:\s*\(|\.|,|$)/i,
    ], 1))) role = clean(m[1]);
    if (!role && (m = first([/thank(?:s| you) for applying (?:for|to the)\s+(?:the\s+)?(.{3,70}?)\s+(?:position|role|opening)/i, /\b(?:for|regarding)\s+(?:the\s+)?(.{3,60}?)\s+(?:position|role|opening|vacancy)\b/i, /(?:interview|invitation)\s*[-–:]\s*(.{3,60})$/i], 1))) role = clean(m[1]);
    if (!company && !pf.portal) {
      const nm = pf.name.replace(/\b(global|careers?|recruit(?:ing|ment|er|ers)?|talent|hr|jobs?|hiring|team|no-?reply|notifications?|acquisition|people)\b/gi, '').replace(/[|·\-–]+\s*$/, '').trim();
      const local = pf.addr.split('@')[0];
      if (ok(nm)) company = nm;
      else if (pf.ats && /^[a-z][a-z0-9-]{1,30}$/.test(local) && !/^(no-?reply|donotreply|do-not-reply|notifications?|jobs?|careers?|talent|recruit\w*|hr|info|mail)$/.test(local)) company = local.charAt(0).toUpperCase() + local.slice(1);
      else if (pf.domain && !FREE_ML.test(pf.domain) && !pf.ats) { const d = pf.domain.split('.').filter((x) => !['com', 'in', 'co', 'org', 'net', 'io', 'mail', 'careers', 'jobs'].includes(x)).pop(); if (d && d.length > 2) company = d.charAt(0).toUpperCase() + d.slice(1); }
    }
    if (!ok(company)) company = '';
    if (!ok(role)) role = '';
    return { company, role, source: pf.source, sender: pf.addr };
  }

  // Find the tracked job an email belongs to, or null.
  function matchMailJob(jobs, m, parsed) {
    const live = jobs.filter((j) => !j.deleted);
    if (m.threadId) { const t = live.find((j) => j.threadId && j.threadId === m.threadId); if (t) return t; }
    const f = fromParts(m.from);
    const nc = norm(parsed.company), nr = norm(parsed.role);
    if (nc) {
      const same = live.filter((j) => norm(j.company) === nc || (norm(j.company).length > 3 && (norm(j.company).includes(nc) || nc.includes(norm(j.company)))));
      if (same.length === 1) return same[0];
      if (same.length > 1 && nr) { const r = same.find((j) => norm(j.role) === nr || norm(j.role).includes(nr) || nr.includes(norm(j.role))); if (r) return r; }
      if (same.length > 1) return same.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0];
    }
    if (!nc && nr) { const r = live.filter((j) => norm(j.role) === nr); if (r.length === 1) return r[0]; }
    if (f.addr) { const e = live.find((j) => j.email && j.email.toLowerCase() === f.addr); if (e) return e; }
    if (f.domain && !FREE_ML.test(f.domain) && !MAIL_PORTALS.some(([re]) => re.test(f.domain)) && !MAIL_ATS.test(f.domain)) {
      const d = live.filter((j) => j.email && domainOf(j.email) === f.domain);
      if (d.length === 1) return d[0];
    }
    return null;
  }

  // ---------- daily apply plan (shared with the Android widget, which repeats these rules) ----------
  // lane: 'auto' = simple quick-apply Claude can submit from your Chrome when you are at the PC,
  //       'you'  = needs you (sign-ins, extra details, declarations or terms). Unset counts as 'you'.
  const SKIP_LANE = ['not_interested', 'on_hold', 'withdrawn'];
  function laneOf(j) {
    if (!j || j.archived || j.deleted || isSubmitted(j) || SKIP_LANE.includes(j.status)) return null;
    return j.lane === 'auto' ? 'auto' : 'you';
  }
  function siteOf(j) {
    const s = String((j && (j.source || j.applyOn)) || '').toLowerCase();
    return /linkedin/.test(s) ? 'LinkedIn' : /naukri/.test(s) ? 'Naukri' : /indeed/.test(s) ? 'Indeed' : 'Other';
  }
  function appliedTime(j) {
    const ts = (j.history || []).filter((h) => h.t === 'status' && /^applied$/i.test(h.s || h.label || '')).map((h) => h.at);
    if (j.appliedAt) ts.push(typeof j.appliedAt === 'number' ? j.appliedAt : Number(j.appliedAt) || Date.parse(j.appliedAt) || 0);
    return ts.filter(Boolean).sort((x, y) => x - y)[0] || 0;
  }
  // Today's counts. Only applications that went in count toward the target; jobs waiting on you do not.
  function dailyStats(jobs, now, min, max) {
    const t = new Date(now || Date.now()), today = todayStr(t), soon = addDays(today, 2);
    const out = { applied: 0, byClaude: 0, auto: 0, you: 0, dueSoon: 0, sites: { LinkedIn: 0, Naukri: 0, Indeed: 0, Other: 0 }, min: min || 10, max: max || 20 };
    (jobs || []).forEach((j) => {
      if (j.deleted) return;
      const a = isSubmitted(j) ? appliedTime(j) : 0;
      if (a && todayStr(new Date(a)) === today) { out.applied++; if (j.appliedBy === 'claude') out.byClaude++; out.sites[siteOf(j)]++; return; }
      const lane = laneOf(j);
      if (!lane) return;
      out[lane]++; out.sites[siteOf(j)]++;
      const due = [j.deadline, j.earlyBird].filter(Boolean).map((d) => String(d).slice(0, 10)).sort()[0];
      if (lane === 'you' && due && due <= soon) out.dueSoon++;
    });
    return out;
  }

  const MAIL_QUERY = 'from:(naukri.com OR indeed.com OR linkedin.com OR foundit.in OR monsterindia.com OR instahyre.com OR wellfound.com OR glassdoor.com OR shine.com OR timesjobs.com OR apna.co OR hirist.tech OR cutshort.io OR iimjobs.com OR internshala.com OR greenhouse.io OR lever.co OR myworkday.com OR workday.com OR smartrecruiters.com OR icims.com OR ashbyhq.com OR taleo.net OR successfactors.com OR zohorecruit.com OR keka.com) OR subject:("your application" OR "thank you for applying" OR "thanks for applying" OR "application received" OR "application status" OR "application update" OR "application was sent" OR "application submitted" OR "you applied" OR interview OR shortlisted OR "offer letter")';

  const api = {
    FIELD_KEYS, applyParsed, parseJobPage, stripTags, STATUSES, INBOX_STATUSES, TRACK_STATUSES, SOURCES, normStatus, nextStatus, isSubmitted, hasResponse, isAwaiting, CLOSED, section, procIssues, procState,
    extractProfile, parseShare, findDuplicate, linkKey, parseSalaryLpa, assessMatch, matchSkills, parseList,
    buildDraft, buildFollowup, mailtoUrl, classifyEmail, followupDue, coLabel,
    classifyMail, parseMailJob, matchMailJob, platformOf, fromParts, MAIL_QUERY, buildMime, b64url, toB64, fromB64Url, extractText, domainOf, uid, todayStr, addDays,
    laneOf, siteOf, appliedTime, dailyStats,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.JobLib = api;
})(typeof self !== 'undefined' ? self : this);
