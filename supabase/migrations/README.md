# Supabase migrations

This directory contains the one migration file currently verified to match the production Supabase migration ledger exactly.

The historical ledger has 36 applied entries, but only one exact SQL source is present here. See [the reconciliation report](../../docs/database-migration-reconciliation.md) before using this directory to provision another environment.

Do not infer that an absent migration was never applied. Do not replay archived SQL or reconstruct missing historical SQL from names alone.
