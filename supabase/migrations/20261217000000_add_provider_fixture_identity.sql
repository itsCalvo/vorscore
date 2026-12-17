alter table public.football_charts_matches add column if not exists provider_fixture_id text;
update public.football_charts_matches
set provider_fixture_id = coalesce(nullif(raw_payload->>'id',''),nullif(raw_payload->>'fixture_id',''),nullif(raw_payload->>'match_id',''),nullif(raw_payload->>'slug',''),slug)
where provider_fixture_id is null;
create index if not exists football_charts_matches_provider_fixture_id_idx on public.football_charts_matches (provider_fixture_id) where provider_fixture_id is not null;