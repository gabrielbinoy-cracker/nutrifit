-- Replace the two placeholders, then run once.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('nutrifit-reminders', '*/5 * * * *', $$
  select net.http_post(url := 'https://YOUR-PROJECT.supabase.co/functions/v1/push',
    headers := '{"x-cron-secret":"YOUR-CRON-SECRET"}'::jsonb) $$);
