# Implementation check

See the [rewrite verification results](../../features/baseline.md) for the route inventory and fixture results.

## Hosted verification on December 13, 2026

- The live Schema V7 column check returned zero missing columns. All six Edge Functions are active in the hosted project. All 77 route and role contracts still match the baseline.
- Deno type-checked the six entrypoints with their pinned dependencies. All seven operation and middleware tests passed. Frontend TypeScript, lint, and production build passed.
- Live checks exercised admin, manager, and technician sign-in, order assignment and completion, private attachment upload and download, manager review, payment settlement, order closure, feedback, and audit logging. The application denied access to an unrelated technician and to users from a different company.
- All 14 dashboard endpoints responded successfully. The run passed 58 application HTTP checks and removed the synthetic accounts, workflow records, and test attachment.

## Intentional limitations

- AI empty; seven optional notification tasks return `skipped` until a real provider is selected; no scheduler or session table created.
- Refresh remains 501. Logout is client-side; 15-minute JWT expiration. Known-account failed login throttling is implemented, but public gateway/IP rate limiting remains an operator task.
- Direct database transactions replace the proposed per-task SQL RPCs. Existing RPC plan files are retained as reference, not executable migrations.
- No branch-coordinate fallback for ranking; missing coordinates rank last. No automatic assignment, no speculative service type allowlist, no storage cleanup retry worker.
- The repository does not include executable Schema V7 or seed files for provisioning a fresh database.
