# Database migrations

Apply `20261213000100_ai.sql` after Schema V7. It creates the private AI schemas, persistence tables, analytics views, and restricted reader role. Existing Schema V7 and Seed V4 are already deployed according to the project owner. Do not rerun either against that database. Reconcile remote migration history before an approved deployment and verify the migration before recording it as applied.

For local development, use the original schema/seed on a fresh local project only. Prefer SQL functions called through a service-only RPC for multi-row writes. Never accept caller-supplied actor claims from public clients. Use SECURITY INVOKER where possible, explicit schema qualification, restrict EXECUTE to service_role, revoke PUBLIC/anon/authenticated execution, and verify scope in each function. If a SECURITY DEFINER function becomes necessary, pin search_path and qualify all identifiers. PostgREST custom schema must be configured if using its Data API; restrict grants to service_role and keep RLS enabled. Do not grant direct client access to the tables.

See `../rpc-plans/` for transaction pseudocode and the [backend README](../../README.md) for AI configuration and fixture verification.
