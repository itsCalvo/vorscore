-- The provider publishes finished results in its daily data refresh.
-- Querying every overdue league every two hours exhausted Vorscore's own
-- 175-request safety budget (99 fixture requests + repeated result requests).
-- Run the results import once daily after the provider's ~06:00 UTC refresh.
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where command ilike '%football-charts-results-sync%'
  order by jobid desc
  limit 1;

  if v_job_id is not null then
    perform cron.alter_job(job_id := v_job_id, schedule := '0 8 * * *');
  else
    perform cron.schedule(
      'football-charts-results-sync-daily',
      '0 8 * * *',
      $job$
        select net.http_post(
          url := 'https://slwghupgnpmvcsuunftt.supabase.co/functions/v1/football-charts-results-sync',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'vorscore_cron_auth' limit 1)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 180000
        );
      $job$
    );
  end if;
end $$;
