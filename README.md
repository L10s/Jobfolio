# Jobfolio

Personal job inbox and application tracker. Share a job post from your phone, it is saved to your Inbox and prepared in the background (details, recruiter email only if it is in the post, customized application email). You review and apply when you choose. Nothing is sent or deleted automatically.

- **Inbox / Tracking / Archive** with processing badges (Ready for review, Needs attention)
- **Sync** across phone and laptop through Supabase (offline queue, field-level merge, realtime)
- **Background processing** in Supabase Edge Functions (`supabase/functions`)
- **Gmail** send and reply tracking (your own Google client ID), optional **Anthropic** key

## Setup
1. Supabase: create a project, run `supabase/schema.sql`, deploy `supabase/functions/process-inbox` and `capture` (`capture` with JWT verification off). Optional secrets: `ANTHROPIC_API_KEY`. Optional: `supabase/cron.sql`.
2. Put the project URL and publishable key in `config.js`.
3. Host the folder on GitHub Pages (static). Open it on your phone, sign in, "Add to Home screen". It then appears in the Android share menu.
4. Settings: add your details and default resume.

## Tests
`node test/mail.test.js` and `node test/mail-real.test.js` (email scan), `node test/sync.test.js` (sync engine), `node test/enrich.test.mjs` (server enrichment, after transpiling `supabase/functions/_shared/enrich.ts`).

## Saving LinkedIn posts without copy-paste

LinkedIn does not let any server or app read its pages, so the post has to be read by your own signed-in browser.

- **Extension (laptop Chrome, and Firefox / Kiwi Browser on Android):** the `extension/` folder.
  - Chrome: open `chrome://extensions`, turn on Developer mode, choose Load unpacked, pick the `extension` folder.
  - Firefox Android: open `about:debugging` on a computer connected to the phone, or install it from a signed build. Kiwi Browser can load the same folder as an unpacked extension.
  - Click the extension icon, paste your quick capture link from Jobfolio Settings, and press Save link.
  - On LinkedIn each post gets a Save to Jobfolio button, and post and job pages get a Save page button.
  - LinkedIn changes its page layout often. If a button stops appearing, select the post text and use Save page.
- **Bookmark (any Chrome):** copy the bookmark code from Settings, add a bookmark, paste it as the address. On a LinkedIn post, select the text, open the bookmark.

## Pages
Home (weekly goal, quick actions, what needs you), Inbox (review cards), Tracking (list, board or table with stage strip), Archive (nothing is auto-deleted), Insights (weekly applications, pipeline, source and reply rates). Laptop: sidebar, shortcuts (N, /, J, K, E), CSV export, desktop reminders. Phone: bottom bar.

## Jobfolio updates
- **Phone and laptop views.** The app picks the right layout automatically when you open it. Tap the E circle (top right on laptop, top left of the Home card on phone) to switch. The switch lasts for that visit only, so the next open is automatic again.
- **Inbox scan.** With Gmail connected, Jobfolio checks your mailbox on open and every 5 minutes while the app is open. Application confirmations, interview, offer and rejection mails from Naukri, Indeed, LinkedIn, Foundit, Instahyre and company career pages are matched to your jobs or added as new ones, tagged with the platform they came from. Job-alert newsletters are ignored. Turn it off in Settings.
- **AI providers.** Settings lets you choose Gemini, Groq or OpenRouter (all have free tiers), Anthropic, or any OpenAI-compatible endpoint. Keys stay in your browser.
- **Jobs found by Claude.** Jobs that Claude finds for you show a Claude chip, a "Found by Claude" filter, and a panel with fit, gaps, why it could not apply, what you need to do, ready-to-paste screening answers, an Open and apply link and an I applied button. Jobs you apply to on a portal or careers site are no longer flagged for a missing recruiter email.
