// Sends the captured text to your own Jobfolio quick-capture link. Nothing goes anywhere else.
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || msg.type !== 'save') return false;
  chrome.storage.local.get('link', async (st) => {
    const link = st && st.link;
    if (!link) { sendResponse({ ok: false, error: 'Add your Jobfolio capture link first (click the extension icon).' }); return; }
    try {
      const r = await fetch(link, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: msg.title || '', text: msg.text || '', url: msg.url || '' }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && (j.ok || j.duplicate)) sendResponse({ ok: true, duplicate: !!j.duplicate });
      else sendResponse({ ok: false, error: j.error || ('Server said ' + r.status) });
    } catch (e) { sendResponse({ ok: false, error: 'Could not reach Jobfolio. Check your connection.' }); }
  });
  return true;
});
