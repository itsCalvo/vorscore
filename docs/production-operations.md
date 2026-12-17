# VorScore production operations

All times below are East Africa Time (EAT, UTC+3). Supabase Cron stores schedules in UTC.

## Daily publication sequence

| EAT | UTC | Job | Purpose |
|---|---:|---|---|
| 04:00 | 01:00 | Football Charts results sync | Refresh results for overdue picks from the prior day. |
| 08:00 | 05:00 | Football Charts full sync | Refresh the fixture/model input feed before publishing. |
| 08:30 | 05:30 | Daily picks snapshot | Build the fresh public selection snapshot after fixture refresh. |
| 09:00 onward | 06:00 onward | Public Telegram slots | Publish only after the feed and snapshot jobs have run. |
| 20:00 | 17:00 | Evening results sync | Capture matches that finish after the early-morning results pass. |

The results sync is capped at 38 provider requests per run. Two daily results passes reserve at most 76 requests; the full fixture refresh reserves up to 99, preserving the shared 175-request daily budget. Overdue-pick leagues are ordered by oldest kickoff first. The settlement worker continues to run every 20 minutes and only settles a pick when its linked fixture has a verified final score.

## Editorial automation

`autoblog-scheduled` retries use a word-count range appropriate to the content type: 320–450 words for corroborated live stories and 650–900 words for evergreen articles. The final quality gate remains authoritative; live stories remain drafts for editorial review, and an evergreen article without a suitable openly licensed image remains a draft.

## Data integrity

`autoblog_runs.post_id` now has a partial index for non-null references. Do not remove unused indexes based only on a single advisor snapshot; evaluate query plans and workload over a representative period first.

## Security notes

Tables intentionally restricted to service-role access should remain without broad authenticated or anonymous RLS policies. Enable leaked-password protection in Supabase Auth settings. Never expose service-role keys or cron secrets in browser code.
