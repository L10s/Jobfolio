// Prepares queued inbox items in the background: reads the link/screenshot, extracts details, drafts the email.
// Never deletes anything and never overwrites a field the user has edited (fields are only filled when empty).
// Auth: the service key (pg_cron / capture) processes everyone's queue; a user JWT processes only that user's.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { enrich } from '../_shared/enrich.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const AI_KEY = Deno.env.get('ANTHROPIC_API_KEY') || '';
const MODEL = Deno.env.get('JOBTRACK_MODEL') || 'claude-sonnet-5-5';
const MAX_ATTEMPTS = 3;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false } });

// deno-lint-ignore no-explicit-any
type Row = { user_id: string; id: string; rev: number; data: Record<string, any> };

async function processRow(row: Row): Promise<string> {
  for (let tries = 0; tries < 3; tries++) {
    const { data: cur } = await admin.from('jobs').select('user_id,id,rev,data').eq('user_id', row.user_id).eq('id', row.id).single();
    if (!cur) return 'gone';
    const job = { ...cur.data, id: cur.id };
    if (job.enrich !== 'pending' && job.enrich !== 'retry') return 'skip';
    const { data: prof } = await admin.from('profiles').select('data').eq('user_id', cur.user_id).maybeSingle();
    let next: Record<string, unknown>;
    try {
      const out = await enrich(job, {
        apiKey: AI_KEY, model: MODEL, profile: prof?.data || {},
        readAttachment: async (a) => {
          const { data, error } = await admin.storage.from('files').download(a.path);
          if (error || !data) return null;
          const buf = new Uint8Array(await data.arrayBuffer());
          let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          return { mime: a.type || data.type || 'image/png', b64: btoa(bin) };
        },
      });
      next = out.job;
    } catch (e) {
      const attempts = (job.enrichAttempts || 0) + 1;
      next = { ...job, enrichAttempts: attempts, enrich: attempts >= MAX_ATTEMPTS ? 'failed' : 'retry', enrichNote: 'Background processing hit a problem: ' + String((e as Error).message || e).slice(0, 120) };
      next.ft = { ...(job.ft || {}), enrich: Date.now(), enrichNote: Date.now(), enrichAttempts: Date.now() };
    }
    delete next.id; delete next.rev;
    // compare-and-set on rev so a concurrent edit by the user is never lost: if it changed, redo from the fresh copy
    const { data: upd, error } = await admin.from('jobs')
      .update({ data: next, rev: cur.rev + 1, link_key: (next.linkKey as string) || null, updated_at: new Date().toISOString() })
      .eq('user_id', cur.user_id).eq('id', cur.id).eq('rev', cur.rev).select('id');
    if (!error && upd && upd.length) return String(next.enrich);
    if (error && /duplicate key|unique/i.test(error.message)) { // same posting already saved: keep this item, drop only the key
      await admin.from('jobs').update({ data: { ...next, enrichNote: 'Looks like a duplicate of a job you already saved' }, rev: cur.rev + 1, link_key: null }).eq('user_id', cur.user_id).eq('id', cur.id).eq('rev', cur.rev);
      return 'duplicate';
    }
  }
  return 'conflict';
}

Deno.serve(async (req) => {
  const auth = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  let userId: string | null = null;
  if (auth !== SERVICE) {
    const { data, error } = await admin.auth.getUser(auth);
    if (error || !data.user) return new Response('unauthorized', { status: 401 });
    userId = data.user.id;
  }
  let q = admin.from('jobs').select('user_id,id,rev,data').in('data->>enrich', ['pending', 'retry']).order('updated_at', { ascending: true }).limit(8);
  if (userId) q = q.eq('user_id', userId);
  const { data: rows, error } = await q;
  if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });
  const results: Record<string, string> = {};
  for (const r of (rows || []) as Row[]) results[r.id] = await processRow(r);
  return new Response(JSON.stringify({ processed: results }), { headers: { 'content-type': 'application/json' } });
});
