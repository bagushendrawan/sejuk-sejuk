# Sejuk Sejuk frontend

Mobile-first React application for the Sejuk Sejuk service workflow. Admins create and assign orders, technicians manage jobs and submit reports, and managers review reports and view performance. It uses the existing Supabase Edge Function API and TanStack Router.

The application keeps feature-specific views under `src/features`, shared UI under `src/components`, shared hooks under `src/hooks`, the workspace page under `src/pages`, the HTTP client and API types under `src/services`, and TanStack Router configuration under `src/routes`. These folders follow `STRUCTURE.md` where they are needed by the current application.

## Setup

1. Install dependencies with `pnpm install`.
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL` to the Supabase project URL. Set `VITE_SUPABASE_ANON_KEY` only if the gateway requires a public key. Never use a service-role key in the frontend.
3. Run `pnpm dev` and sign in with an account provisioned by the backend. The API's account role determines the workspace.

The backend must allow the frontend origin through `ALLOWED_ORIGINS`. Access tokens expire after 15 minutes; refresh sessions are not supported by the current backend, so users must sign in again.

## Role workspaces

- Admins manage customers, orders, technician assignments, payment corrections, customer feedback, users, branches, and company settings. They can view analytics and audit logs.
- Technicians can review assigned jobs, confirm updates, record service reports and payments, upload evidence and receipts, and revise reports returned by a manager.
- Managers review completed reports, view payment and feedback records, and use read-only operations and analytics tools.
- All roles have profile and password settings. Completed orders can open a prefilled WhatsApp message for an operator to send.

## Verification and limitations

Run `pnpm exec tsc --noEmit`, `pnpm lint`, and `pnpm build`. See the [hosted backend verification](../supabase-backend/docs/IMPLEMENTATION.md) for the Edge Functions and Storage checks. Customer creation, order creation, and initial assignment are separate requests. The form reuses a saved customer on retry and allows retrying a failed assignment after an order is saved.

The backend has no operations AI endpoint or automatic notification delivery. The WhatsApp link opens a draft that the operator reviews and sends.

## AI workspace tools

Admins and managers can open **Ask AI** across workspace pages and switch between Assistant and Operational Insight. The popup uses the existing authenticated AI endpoints and keeps its conversation in memory. The workflow supervisor appears on the operations dashboard and completed orders. Admins and the technician who recorded a payment can review extracted fields from its uploaded receipt in the payment history panel. AI setup, verification, and runtime limits are documented in the [backend README](../supabase-backend/README.md#7-ai-features).
