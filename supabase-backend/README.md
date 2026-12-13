# Sejuk Sejuk — Supabase backend

TypeScript Edge Functions implementing the supplied roadmap. Six HTTP modules and 14 dashboard widgets. AI is empty. Notification delivery and refresh sessions are intentionally disabled (no provider/session table in the supplied guide).

**Status:** the six functions are deployed to the existing Supabase project with Schema V7. Use `supabase/setup/check-schema.sql` to inspect the required columns, enums, and constraints on another project before deploying there. The repository does not include a standalone schema or seed.

## 1. Setup

Prerequisites: Node.js, Supabase CLI, your existing Supabase project. Install Deno if you want to run the unit tests or resolve the real dependency types locally.

```bash
npx supabase --version
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
```

`supabase/config.toml` disables the platform JWT verifier for these six functions because the application uses its own JWTs. Do not expose the `company_service` schema to browser clients or grant anon/authenticated direct table access. The functions access Postgres directly using `SUPABASE_DB_URL`; requests are authorized by application code, not RLS. Supabase provides the database URL and service-role key to hosted Edge Functions. All these credentials are server-side only.

Run `supabase/setup/check-schema.sql` in the Supabase SQL Editor and compare the results against the existing schema. Use `supabase/setup/storage.sql` if the two private buckets are missing. Provision active admin, manager, and technician accounts through your database administration process if the target project lacks them.

Set your own random JWT secret, at least 32 characters, and the exact frontend origins:

```bash
npx supabase secrets set APP_JWT_SECRET="YOUR_RANDOM_SECRET_AT_LEAST_32_CHARACTERS"
npx supabase secrets set ALLOWED_ORIGINS="http://localhost:3000,https://YOUR_FRONTEND.vercel.app"
```

To generate a secret, use `openssl rand -hex 32`. Never use the demo password or put your database URL, signing secret or service-role key in your frontend.

## 2. Deploy

After checking your schema and configuring secrets:

```bash
npx supabase functions deploy auth
npx supabase functions deploy admin
npx supabase functions deploy order
npx supabase functions deploy report
npx supabase functions deploy review
npx supabase functions deploy dashboard
```

Deploy these six functions and `ai` when AI features are enabled. `_shared` is not a deployable endpoint. Apply the company-scoped users migration after Schema V7 and the AI migration before deploying these updated functions; it gives admins company membership without a branch and makes customer addresses optional. Reconcile the remote migration history before applying it. Do not rerun Schema V7 or the original seed.

The functions use Drizzle ORM with Postgres.js, one connection per function, TLS, and `prepare: false`. Handlers use `db.transaction` and parameterized SQL to commit domain writes and audit rows together. Order-related mutations lock the order row first. The existing deferred FK must permit creating an order and its first version in the same transaction. Private Storage is accessed via supabase-js. For hosted DB networking use Supabase's documented connection options. The local Docker DB may require a different URL/TLS setting.

## 3. API example

```bash
curl -X POST 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/auth/login' \
  -H 'Content-Type: application/json' \
  -d '{"email":"YOUR_SEEDED_EMAIL","password":"YOUR_PASSWORD"}'
```

Login returns `data.user`, `data.access_token`, `data.expires_in`. Use the access token in `Authorization: Bearer <token>` on every protected API. The frontend can use fetch/Axios. Include the project publishable key as `apikey` if your gateway requires it. Request bodies are JSON; file upload uses multipart field `file`.

```bash
curl 'https://YOUR_PROJECT_REF.supabase.co/functions/v1/order?page=1&limit=20' \
  -H 'Authorization: Bearer YOUR_ACCESS_TOKEN'
```

Responses: `{data, request_id}` or `{data, meta, request_id}` for lists and dashboards. Errors: `{error:{message},request_id}` with HTTP status. List pages default to 20 and max 100. Date filters use Malaysia calendar dates, `from` inclusive and `to` exclusive. All required dashboard date ranges are limited to 366 days.

## 4. Structure

```text
supabase/
  config.toml
  functions/
    _shared/audit-log.ts  # audit insert inside the caller's transaction
    _shared/auth-middleware.ts # JWT, active account, and route roles
    _shared/database.ts   # Drizzle and the Postgres.js connection
    _shared/http-error.ts # HTTP error type and response formatting
    _shared/http-middleware.ts # Hono setup, CORS, request IDs, and input parsing
    _shared/jwt-secret.ts # load and validate the app signing secret
    _shared/upload-file.ts # validate and upload a file
    auth/                 # login, logout, profile, password, refresh
    admin/                # users, branches, company, audit logs
    order/                # customers, order versions, assignments, timeline, ranking
    report/               # reports, attachments, payments
    review/               # manager decision and customer feedback
    dashboard/            # 14 widget endpoints
    ai/                   # intentionally empty
  notifications/          # disabled provider stubs
  setup/                  # read-only schema check and optional bucket creation
  migrations/             # original instructions only, no schema changes
  rpc-plans/              # original reference plans, not executable
```

Each function registers routes and roles in its own `index.ts` and serves a Hono app with `Deno.serve`. Middleware validates requests and checks the JWT, active account, and route role before calling a protected handler. Hono's `onError` sends the standard error response. Handler scripts use descriptive filenames and own their business queries, record scope, and transactions. Attachment and receipt handlers use the shared uploader and manage their own signing and cleanup. API documentation and dashboard examples are in `docs/`.

## 5. Deliberate decisions and remaining checks

- Users and orders derive company scope from their branch. The functions use `assignments.assigned_version_id` and `report_attachments.document_url` in PostgreSQL while serving the existing API fields. Audit rows for user actions use `actor_type = 'user'`. The database generates the order number and report final amount.
- No location fallback: technician ranking uses order service coordinates to the technician branch. Missing coordinates produce `null` distance and sort last. Exclude the current assignee, then sort distance, weekly noncancelled distinct jobs, ID. Busy technicians remain eligible. This deliberately simplifies the roadmap's proposed branch fallback.
- Custom JWT expires after 12 hours. Logout is client-side (no token revocation); refresh returns 501 because no refresh-session storage exists. Role/status are reloaded on every request. Known-account failed logins are audited and limited to five per 15 minutes. Unknown accounts are logged without personal details; configure gateway/IP rate limiting before exposing the login endpoint publicly. No external throttling service or dummy password fallback added.
- Service type is validated as nonempty; no supplied service allowlist was available. Payment method is validated by the existing DB enum (card explicitly rejected). No invented lookup table.
- Storage buckets are private; stable authenticated object URLs are stored and temporary signed URLs are returned for authorized reads. Maximum 20 MB per file, six attachments per report, JPEG/PNG/WebP/MP4/PDF (receipt excludes MP4). Failed storage cleanup is logged, without an automatic retry or background worker.
- Dashboard/list aggregation is intentionally simple and suitable for small demo data. It does not implement a high-volume reporting pipeline. No new SQL functions or indexes were added.

## 6. Validation

```bash
deno check --node-modules-dir=none --no-lock supabase/functions/{auth,admin,order,report,review,dashboard}/index.ts
deno test --node-modules-dir=none --no-lock --allow-env=APP_JWT_SECRET tests/
```

`docs/smoke-checks.md` lists integration tests to perform with the real schema and test users before using the system. The operation tests in `tests/` use a synthetic signing key and a database stub.

The [backend rewrite baseline](../features/baseline.md) records all 77 routes and the rewrite's fixture results. See [implementation verification](docs/IMPLEMENTATION.md) for hosted checks.

[API contracts](docs/API.md) · [Widget examples](docs/WIDGETS.md) · [Original roadmap](docs/ROADMAP.md)

Supabase documentation: https://supabase.com/docs/guides/functions/connect-to-postgres and https://supabase.com/docs/guides/functions/secrets.

## 7. AI features

- **Operational insight** uses model-generated read-only SQL over company-scoped views, with up to two retries after a query error. Supported data covers job completions, service photos, recorded payments, customer ratings, active technician workload, order statuses, and pending workflow findings.
- **Workflow supervisor** runs on demand from a completed order. It records evidence, model-generated findings and review suggestions. The dashboard summarizes the latest successful analyses of current report revisions. Managers and admins can resolve or dismiss findings.
- **Receipt understanding** reads an already uploaded private payment receipt. It retains the extraction and the human-confirmed values. Admins can apply a positive MYR correction with a reason through the existing payment service. Technicians can review their own receipts. The original manual payment and receipt actions remain available.

### Configuration and migration order

Apply [the AI migration](supabase/migrations/20261213000100_ai.sql) after Schema V7. Run [the schema inventory](supabase/setup/check-schema.sql) against an authorized schema before deploying. Keep `ai_service` and `ai_analytics` out of the public Data API. Provision login for `sejuk_ai_reader` through a secure credential mechanism and configure its TLS URL as `AI_DATABASE_URL`. The migration creates the role with `NOLOGIN` and supplies its permissions. The AI function refuses analytics connections using another role. Treat this credential as a private cross-company service credential. The application sets the authenticated company in each read-only transaction.

Use `OPENROUTER_API_KEY` in the server environment. The default model is `deepseek/deepseek-v4.1-flash-1017`. `OPENROUTER_MODEL_NAME` overrides the default, and `AI_QUERY_MODEL`, `AI_RESPONSE_MODEL`, `AI_SUPERVISOR_MODEL`, and `AI_DOCUMENT_MODEL` override it for individual tasks. Select a model and provider route that support strict JSON Schema and zero data retention. [DeepSeek model details](https://openrouter.ai/deepseek/deepseek-v4.1-flash-1017)

Set `AI_DOCUMENT_MODEL` to a model with image, native PDF and structured output support. OpenRouter lists Gemini 3.1 Flash Lite as one candidate. Verify eligibility under the configured routing and retention policy before enabling receipt processing with `AI_DOCUMENT_ENABLED=true`. The function accepts JPEG, PNG, WebP and PDFs up to 4 MB and limits PDFs to five pages. [Gemini model details](https://openrouter.ai/google/gemini-3.1-flash-lite)

Keep the existing `SUPABASE_URL`, `SUPABASE_DB_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_JWT_SECRET` and `ALLOWED_ORIGINS` settings. The frontend uses the existing Supabase API URL and the custom session token. The Supabase gateway setting leaves JWT verification to the existing Hono middleware for this function.

### Local verification and rollback

On an empty disposable PostgreSQL cluster, run these commands from `supabase-backend`. The fixture schema intentionally contains only the business tables and fields used by the tests.

```bash
psql -v ON_ERROR_STOP=1 --single-transaction -f tests/fixtures/ai-schema.sql \
  -f tests/fixtures/ai-data.sql -f supabase/migrations/20261213000100_ai.sql
psql -v ON_ERROR_STOP=1 -c 'ALTER ROLE sejuk_ai_reader LOGIN'
deno check --frozen -c supabase/functions/ai/deno.json supabase/functions/ai/index.ts
deno test --node-modules-dir=none --no-lock --allow-env \
  --allow-net=127.0.0.1:18795,127.0.0.1:18796 tests/
```

Use `PGHOST`, `PGPORT`, `PGDATABASE` and `PGUSER` for the disposable fixture and provide its owner and restricted reader URLs as `TEST_AI_OWNER_URL` and `TEST_AI_READER_URL`. The test command assumes PostgreSQL listens on port 18795 with TLS available. The receipt test starts a synthetic local storage server on port 18796. With a running Supabase stack, use `supabase functions serve ai --env-file <local-server-env>` for the gateway and Edge worker.

For an approved release, verify the migration and reader grants in a staged project, configure server secrets there, deploy the AI function, then release the frontend. To roll back, roll back the frontend and disable the AI function first. Retain the AI tables and existing audit rows so reviews and original extractions remain available for an authorized recovery.

See the [verification report](../sejuk-ai-spec/checks/verification-report.md) for executed checks and remaining release gates.
