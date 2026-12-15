const $ = (id) => document.getElementById(id);
const say = (m) => { $('msg').textContent = m; };
chrome.storage.local.get('link', (s) => { if (s && s.link) $('link').value = s.link; });
$('store').onclick = () => {
  const v = $('link').value.trim();
  if (!/^https:\/\/.+\/functions\/v1\/capture\?token=[a-f0-9]{20,}$/i.test(v)) { say('That does not look like a capture link.'); return; }
  chrome.storage.local.set({ link: v }, () => say('Link saved.'));
};
$('page').onclick = async () => {
  say('Reading the page…');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: () => {
      const sel = String(getSelection() || '').trim();
      const p = location.pathname;
      const onFeed = /^\/(feed\/?|mynetwork|notifications|messaging|search)/.test(p) && !/^\/feed\/update\//.test(p);
      let x = sel;
      if (!x && !onFeed) {
        const n = document.querySelector('.jobs-description, .jobs-search__job-details--container, .feed-shared-update-v2, main') || document.body;
        x = n.innerText;
      }
      return { t: document.title, u: location.href, x: x.slice(0, 8000), onFeed: onFeed && !sel };
    } });
    const d = r.result;
    if (d.onFeed) { say('This is a feed page with many posts. Select (drag over) the job post text first, then click again.'); return; }
    if (!d.x || d.x.length < 40) { say('Nothing to save here. Select the job text first.'); return; }
    chrome.runtime.sendMessage({ type: 'save', title: d.t, text: d.x, url: d.u }, (res) => say(!res ? 'No reply from the extension.' : res.ok ? (res.duplicate ? 'Already in your inbox.' : 'Saved to your inbox.') : (res.error || 'Could not save.')));
  } catch (e) { say('This page cannot be read here.'); }
};
