// A small floating "Save" button with the Jobfolio logo that follows the LinkedIn post (or job) you are pointing at.
// It only reads the one post you click it for, in your own signed-in browser. Nothing is applied or sent anywhere but your own capture link.
(() => {
  const NOISE = /^(like|comment|repost|send|share|follow|connect|\+?\s*follow|\d+[\d,.]*\s*(likes?|comments?|reposts?)?|promoted|\d+[smhdw]|•.*|\.\.\.|…more|see more|reactions?)$/i;
  const CHROME = /^(feed post|feed post number \d+|.{2,60} (likes|loves|celebrates|supports|commented on|reposted|finds this (?:funny|insightful)|follows?) (this|.{0,40}'s post)|suggested|visible to anyone on or off linkedin|edited|view .{0,40} profile|.{0,40}\b(followers|connections)\b|\d+(st|nd|rd)\+?|·\s*(1st|2nd|3rd\+?)|verified)$/i;
  const clean = (t) => String(t || '').split('\n').map((l) => l.trim()).filter((l) => l && !NOISE.test(l) && !CHROME.test(l)).join('\n').slice(0, 8000);
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
  const say = (m) => { const d = document.createElement('div'); d.className = 'jt-toast'; d.textContent = m; document.body.appendChild(d); setTimeout(() => d.remove(), 2600); };
  const JOB_SEL = '.jobs-description, .jobs-search__job-details--container, .job-view-layout, .jobs-details, .scaffold-layout__detail';

  // find the single post (or job pane) that contains the element under the pointer.
  // LinkedIn hides the "Like/Comment" words on narrower windows, so several signals are tried.
  const ACT = /^(react\s+)?(like|comment|repost|send|share)\b|^open control menu for post|^hide post|^dismiss post|^hide or report|^unfollow|^follow\b/i;
  const looksLikePost = (el) => {
    const r = el.getBoundingClientRect();
    if (r.height < 120 || r.width < 300) return 0;
    const t = el.innerText || '';
    if (t.length < 120) return 0;
    if (t.length >= 9000) return -1; // grew into the whole feed
    // A: word buttons
    if (/(^|\s)Like(\s|$)/.test(t) && (t.match(/(^|\s)Comment(\s|$)/g) || []).length === 1) return 1;
    // B: icon-only buttons, matched by their accessible names
    const names = [...el.querySelectorAll('button[aria-label], [role=button][aria-label]')].map((b) => b.getAttribute('aria-label') || '').filter((n) => ACT.test(n.trim()));
    const comments = names.filter((n) => /^comment/i.test(n.trim())).length;
    if (comments === 1 && names.length >= 2) return 1;
    return 0;
  };
  function findTarget(node) {
    if (!(node instanceof Element)) return null;
    const job = /^\/jobs\//.test(location.pathname) && node.closest(JOB_SEL);
    if (job) return { el: job, kind: 'job' };
    let el = node, hops = 0, fallback = null;
    while (el && el !== document.body && hops++ < 30) {
      const v = looksLikePost(el);
      if (v === 1) return { el, kind: 'post' };
      if (v === -1) break;
      // C: a wide card whose neighbours are cards of the same width (a feed list)
      if (!fallback && el.parentElement) {
        const r = el.getBoundingClientRect(), t = el.innerText || '';
        if (r.width >= 400 && r.height > 150 && t.length > 150 && t.length < 9000) {
          const sib = [...el.parentElement.children].filter((c) => Math.abs(c.getBoundingClientRect().width - r.width) < 8);
          if (sib.length >= 2) fallback = { el, kind: 'post' };
        }
      }
      el = el.parentElement;
    }
    return fallback;
  }

  function urlFor(el, kind) {
    const m = (el.outerHTML || '').match(/urn:li:(?:activity|ugcPost|share):\d+/);
    if (m) return 'https://www.linkedin.com/feed/update/' + m[0] + '/';
    if (kind === 'job') return location.href;
    if (/\/(feed\/update|posts)\//.test(location.pathname)) return location.href;
    return location.origin + '/feed/#jf-' + hash(clean(el.innerText).slice(0, 400)); // keeps different feed posts apart
  }

  const btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'jf-float'; btn.hidden = true;
  const img = document.createElement('img'); img.alt = ''; try { img.src = chrome.runtime.getURL('icon.png'); } catch (e) {}
  const lab = document.createElement('span'); lab.textContent = 'Save';
  btn.append(img, lab);
  document.body.appendChild(btn);

  let cur = null, hideT = 0, raf = 0, pinned = false;
  const saved = new WeakSet();
  const setLabel = (t, ok) => { lab.textContent = t; btn.classList.toggle('jf-ok', !!ok); };

  // Sits in the empty gutter just outside the right edge of the post, lower-middle of the screen, so it never covers LinkedIn's own buttons.
  function place() {
    raf = 0;
    if (!cur || btn.hidden || cur.sel) return;
    const r = cur.el.getBoundingClientRect(), top0 = 84, bw = btn.offsetWidth || 100, bh = btn.offsetHeight || 34;
    const vTop = Math.max(r.top, top0), vBot = Math.min(r.bottom, innerHeight - 16);
    if (vBot - vTop < 60) { btn.hidden = true; return; }
    const want = innerHeight * 0.58;                       // where the gutter is empty on LinkedIn (below the side cards)
    const top = Math.min(Math.max(want, vTop + 8), vBot - bh - 8);
    let left = r.right + 6;
    if (left + bw > innerWidth - 6) left = r.right - bw - 8; // no room outside: tuck inside the right edge
    btn.style.top = top + 'px'; btn.style.left = Math.max(8, left) + 'px';
  }
  const queuePlace = () => { if (!raf) raf = requestAnimationFrame(place); };

  function show(t) {
    clearTimeout(hideT);
    if (!cur || cur.el !== t.el || cur.sel) { cur = t; saved.has(t.el) ? setLabel('Saved ✓', true) : setLabel(t.kind === 'job' ? 'Save job' : 'Save post', false); }
    btn.hidden = false; place();
  }
  const hideSoon = () => { clearTimeout(hideT); hideT = setTimeout(() => { btn.hidden = true; cur = null; }, 450); };

  let moveT = 0;
  document.addEventListener('mouseover', (e) => {
    if (btn.contains(e.target)) { clearTimeout(hideT); return; }
    clearTimeout(moveT);
    moveT = setTimeout(() => { if (cur && cur.sel && String(getSelection() || '').trim().length > 40) return; const t = findTarget(e.target); if (t) show(t); else hideSoon(); }, 120);
  }, true);
  // selecting text anywhere on LinkedIn also shows the button next to the selection
  document.addEventListener('mouseup', () => setTimeout(() => {
    const sel = getSelection(), txt = String(sel || '').trim();
    if (!sel || sel.rangeCount === 0 || txt.length < 40 || btn.contains(sel.anchorNode)) return;
    const rg = sel.getRangeAt(0).getBoundingClientRect();
    const host = sel.anchorNode && (sel.anchorNode.nodeType === 1 ? sel.anchorNode : sel.anchorNode.parentElement);
    cur = { el: host.closest('[role=listitem], article, .feed-shared-update-v2, main') || host, kind: 'post', sel: true };
    setLabel('Save selection', false); btn.hidden = false; clearTimeout(hideT);
    btn.style.top = Math.max(84, rg.bottom + 8) + 'px'; btn.style.left = Math.max(8, Math.min(rg.left, innerWidth - 150)) + 'px';
    pinned = true;
  }, 10));
  btn.addEventListener('mouseenter', () => clearTimeout(hideT));
  btn.addEventListener('mouseleave', hideSoon);
  addEventListener('scroll', queuePlace, true);
  addEventListener('resize', queuePlace);

  btn.addEventListener('click', (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!cur) return;
    const t = cur, sel = String(getSelection() || '').trim();
    const text = clean(sel.length > 40 && t.el.contains(getSelection().anchorNode) ? sel : t.el.innerText);
    if (text.length < 40) { say('Nothing to save here.'); return; }
    setLabel('Saving…', false);
    chrome.runtime.sendMessage({ type: 'save', title: t.kind === 'job' ? document.title : '', text, url: urlFor(t.el, t.kind) }, (res) => {
      if (chrome.runtime.lastError || !res) { setLabel('Save', false); say('Jobfolio extension was not reachable. Reload the page.'); return; }
      if (res.ok) { saved.add(t.el); setLabel(res.duplicate ? 'Already saved ✓' : 'Saved ✓', true); say(res.duplicate ? 'Already in your Jobfolio inbox' : 'Saved to your Jobfolio inbox'); }
      else { setLabel('Save', false); say(res.error || 'Could not save'); }
    });
  });
})();
