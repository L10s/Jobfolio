-- Jobfolio schema. Run once in Supabase (SQL editor), or apply as a migration.
create extension if not exists pgcrypto;

create table if not exists public.jobs (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id         text not null,
  data       jsonb not null,
  rev        int  not null default 1,
  link_key   text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, id)
);
-- the same posting can only be saved once per user, whichever device shared it
create unique index if not exists jobs_user_link_uniq on public.jobs (user_id, link_key) where link_key is not null;
create index if not exists jobs_user_updated on public.jobs (user_id, updated_at desc);
create index if not exists jobs_pending on public.jobs ((data->>'enrich')) where data->>'enrich' in ('pending','failed');

create table if not exists public.profiles (
  user_id       uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  data          jsonb not null default '{}'::jsonb,
  rev           int  not null default 1,
  capture_token text not null unique default encode(gen_random_bytes(18), 'hex'),
  updated_at    timestamptz not null default now()
);

alter table public.jobs     enable row level security;
alter table public.profiles enable row level security;
drop policy if exists jobs_own on public.jobs;
create policy jobs_own on public.jobs for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists profiles_own on public.profiles;
create policy profiles_own on public.profiles for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.job_json(r public.jobs) returns jsonb language sql immutable as
$$ select r.data || jsonb_build_object('id', r.id, 'rev', r.rev) $$;

-- Optimistic-concurrency upsert. Runs as the caller, so RLS applies.
create or replace function public.upsert_job(p_id text, p_data jsonb, p_expected int, p_link text)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare cur public.jobs; dup public.jobs; v_link text := nullif(p_link, '');
begin
  select * into cur from public.jobs where user_id = auth.uid() and id = p_id for update;
  if not found then
    if p_expected > 0 then return jsonb_build_object('ok', false, 'error', 'gone'); end if;
    if v_link is not null then
      select * into dup from public.jobs where user_id = auth.uid() and link_key = v_link;
      if found then return jsonb_build_object('ok', false, 'duplicate', public.job_json(dup)); end if;
    end if;
    begin
      insert into public.jobs (id, data, rev, link_key) values (p_id, p_data - 'rev' - 'id', 1, v_link) returning * into cur;
    exception when unique_violation then
      select * into dup from public.jobs where user_id = auth.uid() and link_key = v_link;
      return jsonb_build_object('ok', false, 'duplicate', public.job_json(dup));
    end;
    return jsonb_build_object('ok', true, 'record', public.job_json(cur));
  end if;
  if cur.rev <> p_expected then
    return jsonb_build_object('ok', false, 'conflict', true, 'record', public.job_json(cur));
  end if;
  update public.jobs set data = p_data - 'rev' - 'id', rev = rev + 1, link_key = v_link, updated_at = now()
   where user_id = auth.uid() and id = p_id returning * into cur;
  return jsonb_build_object('ok', true, 'record', public.job_json(cur));
end $$;

create or replace function public.upsert_profile(p_data jsonb, p_expected int)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare cur public.profiles;
begin
  select * into cur from public.profiles where user_id = auth.uid() for update;
  if not found then
    insert into public.profiles (data, rev) values (p_data - 'rev' - 'id', 1) returning * into cur;
    return jsonb_build_object('ok', true, 'record', cur.data || jsonb_build_object('id', 'profile', 'rev', cur.rev));
  end if;
  if cur.rev <> p_expected then
    return jsonb_build_object('ok', false, 'conflict', true, 'record', cur.data || jsonb_build_object('id', 'profile', 'rev', cur.rev));
  end if;
  update public.profiles set data = p_data - 'rev' - 'id', rev = rev + 1, updated_at = now() where user_id = auth.uid() returning * into cur;
  return jsonb_build_object('ok', true, 'record', cur.data || jsonb_build_object('id', 'profile', 'rev', cur.rev));
end $$;

grant execute on function public.upsert_job(text, jsonb, int, text) to authenticated;
grant execute on function public.upsert_profile(jsonb, int) to authenticated;
revoke execute on function public.upsert_job(text, jsonb, int, text) from anon, public;
revoke execute on function public.upsert_profile(jsonb, int) from anon, public;

-- Realtime
do $$ begin
  begin alter publication supabase_realtime add table public.jobs; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end;
end $$;

-- Private file storage: <user_id>/resume/..., <user_id>/inbox/<job>/...
insert into storage.buckets (id, name, public) values ('files', 'files', false) on conflict (id) do nothing;
drop policy if exists files_own_select on storage.objects;
drop policy if exists files_own_insert on storage.objects;
drop policy if exists files_own_update on storage.objects;
drop policy if exists files_own_delete on storage.objects;
create policy files_own_select on storage.objects for select to authenticated using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_own_insert on storage.objects for insert to authenticated with check (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_own_update on storage.objects for update to authenticated using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy files_own_delete on storage.objects for delete to authenticated using (bucket_id = 'files' and (storage.foldername(name))[1] = auth.uid()::text);
