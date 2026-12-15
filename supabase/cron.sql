-- Optional safety net: retry the background queue every 2 minutes even if no app is open.
-- Replace PROJECT_REF and store the service key in Vault first:
--   select vault.create_secret('<service_role_key>', 'service_key');
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('jobtrack-process-inbox', '*/2 * * * *', $$
  select net.http_post(
    url := 'https://PROJECT_REF.supabase.co/functions/v1/process-inbox',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_key'))
  );
$$);
