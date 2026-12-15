-- Football Charts is the sole football data provider.
-- Import recent completed results daily at 04:00 Africa/Nairobi (01:00 UTC).
do $$
declare
  results_job_id bigint;
begin
  select jobid into results_job_id
  from cron.job
  where command ilike '%football-charts-results-sync%'
  order by jobid desc
  limit 1;

  if results_job_id is not null then
    update cron.job
    set schedule = '0 1 * * *'
    where jobid = results_job_id;
  else
    perform cron.schedule(
      'football-charts-results-archive',
      '0 1 * * *',
      $job$
        select net.http_post(
          url := 'https://slwghupgnpmvcsuunftt.supabase.co/functions/v1/football-charts-results-sync',
          headers := jsonb_build_object(
            'Content-Type','application/json',
            'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='vorscore_cron_auth' limit 1)
          ),
          body := '{}'::jsonb,
          timeout_milliseconds := 180000
        );
      $job$
    );
  end if;
end $$;

comment on table public.football_charts_matches is
  'Vorscore fixture and results archive sourced exclusively from Football Charts. Daily results import runs at 04:00 Africa/Nairobi; settlement reads stored final scores.';
