create index if not exists autoblog_runs_post_id_idx on public.autoblog_runs (post_id) where post_id is not null;
