# Supabase migration reconciliation

**Project:** `slwghupgnpmvcsuunftt`  
**Checked:** 2026-12-17  
**Scope:** Supabase migration ledger versus the GitHub repository.

## Findings

- Supabase records **36 applied migrations**.
- `supabase/migrations/` contained **10 SQL files** before this reconciliation.
- Only **one** file exactly matched an applied ledger version and name:
  - `20261216013405_create_telegram_delivery_attempts.sql`
- The other **35 applied migration definitions are not present in the repository under their recorded version/name**.
- Seven August SQL files are legacy/bootstrap scripts with date-only filenames, not entries in the current Supabase migration ledger. Their intended objects/columns are present in the live schema, but current state cannot prove which script originally created them.
- Two December results-scheduling SQL files were not valid records of applied migrations:
  - `20261216080000_daily_results_sync_budget.sql` has no matching applied ledger entry and would schedule a different run time (08:00 UTC) if applied.
  - `20261216090000_daily_results_archive.sql` describes the same 01:00 UTC / 04:00 EAT schedule as the applied migration `20261215233720_daily_results_archive_4am_eat`, but it does not have the same version/name. It is **not certified as the original migration source**.

## Applied migrations with source absent from the repository

The following 35 ledger entries have no exact corresponding SQL file in `supabase/migrations/`:

| Version | Applied migration |
|---|---|
| 20261120235451 | create_skorbot_predictions |
| 20261121014812 | restrict_predictions_management_to_vorscore_admin |
| 20261126000203 | security_invoker_view_and_function_search_path |
| 20261210000754 | create_daily_prediction_picks |
| 20261210000925 | publish_daily_picks_atomically_and_schedule |
| 20261210001152 | restrict_daily_pick_snapshot_writes |
| 20261210004724 | vorscore_api_budget_guard |
| 20261210225225 | create_daily_accumulators_products |
| 20261210233149 | restrict_vorscore_admin_writes |
| 20261211004951 | create_vip_membership_tables |
| 20261211005004 | schedule_vip_membership_maintenance |
| 20261211235848 | admin_manage_daily_prediction_picks |
| 20261212000026 | admin_read_all_blog_posts |
| 20261212001738 | admin_operations_content_and_audit |
| 20261213104228 | enforce_single_vip_trial_per_telegram_user |
| 20261213104329 | make_vip_trial_strictly_one_time |
| 20261213113111 | vip_telegram_tip_delivery_tracking |
| 20261213113159 | schedule_automatic_vip_tips |
| 20261213161646 | vip_manual_and_scheduled_publication |
| 20261213161736 | schedule_vip_tips_at_11am_eat |
| 20261215233720 | daily_results_archive_4am_eat |
| 20261216002514 | add_results_diagnostics_and_admin_score_entry |
| 20261216010643 | restrict_legacy_fixture_match_writes_to_admin |
| 20261216010654 | index_uncovered_foreign_keys |
| 20261216010713 | optimize_admin_rls_policy_auth_calls |
| 20261216010722 | restrict_service_only_table_grants |
| 20261216011631 | consolidate_public_and_admin_select_policies |
| 20261216011652 | remove_duplicate_fixtures_unique_constraint |
| 20261216012244 | make_telegram_cron_check_delivery_responses |
| 20261216012348 | restore_async_telegram_cron_delivery_calls |
| 20261216201014 | autoblog_editorial_workflow |
| 20261216203733 | autoblog_daily_automation_and_image_attribution |
| 20261216204624 | autoblog_live_story_discovery |
| 20261216204745 | schedule_autoblog_live_scout |
| 20261216234702 | revoke_anon_write_grants_public_tables |

## Actions taken

1. Preserved the seven legacy August SQL files under `database/legacy-migrations/`, outside the active Supabase migration directory.
2. Preserved both December results-scheduling SQL candidates in that same archive directory, outside the active migration directory.
3. Kept the exact matching Telegram delivery migration in `supabase/migrations/`.
4. Did **not** edit `supabase_migrations.schema_migrations`, replay any migration, or alter production schema as part of this reconciliation.
5. Verified the live results-sync cron job is active at `0 1 * * *` (01:00 UTC / 04:00 EAT), consistent with the recorded `daily_results_archive_4am_eat` migration.

## Remaining recovery work

The 35 missing migration SQL definitions cannot be recovered from the migration ledger alone; the ledger stores version/name metadata, not the original SQL text. Recover them from prior developer machines, deployment artifacts, backups, or SQL editor history. Do not reconstruct and label guessed SQL as original migrations.

After recovery, compare each file's version/name against the ledger and validate its effects against the current schema. For a fresh environment, create a separately reviewed baseline/snapshot and a forward-only migration path; do not replay the historical migrations against production.
