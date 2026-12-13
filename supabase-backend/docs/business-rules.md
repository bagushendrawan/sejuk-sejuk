> Original planning reference. See the root README and IMPLEMENTATION.md for the implemented behavior and deviations.

# Proposed business rules — confirm before implementing

These are implementation defaults, not extra constraints already in Schema V7.

## Auth and scope
- Admin and manager can access their company across branches; technician can access own active or historical assigned jobs, reports and permitted payments only. Deny by default. Customers have no login role; feedback is recorded by admin on behalf of customer. Bootstrap at least one admin and manager securely because Seed V4 only contains technicians. Never return password_hash.
- Custom app JWT is distinct from Supabase Auth. Disable platform verification only for the custom-token handlers and perform explicit verification at every protected route. Use strong random secret, no hardcoded demo key. Failed unknown email cannot be put in audit_logs because company_id is mandatory; use sanitized security logs. Without refresh/session storage logout is client-side and access tokens expire naturally.

## Order and assignment transitions
| Action | From order | To order | Assignment rule |
|---|---|---|---|
| Create | none | new | none |
| Assign | new | assigned | new assigned |
| Reassign | assigned | assigned | cancel/end old; insert new |
| Acknowledge / depart | assigned | assigned | timestamp updates |
| Start | assigned | in_progress | assignment in_progress |
| Submit report | in_progress | in_progress | report created; no status change |
| Complete | in_progress | job_done | complete/end assignment |
| Reject report | job_done | job_done | new revision allowed |
| Revise | job_done | job_done | same completed assignment |
| Approve | job_done | reviewed | unchanged |
| Close | reviewed | closed | unchanged |
| Postpone | new/assigned | postponed | cancel/end active assignment |
| Resume | postponed | new | explicit assignment required |
| Cancel | new/assigned/postponed | cancelled | cancel/end active assignment |

- Do not edit orders after work starts by default; a material amendment after start requires explicit policy. Update order via new version; require re-acknowledgement of latest version before departure/start. For schedule changes after departure decide whether to reset departed_at or block updates; proposed default block changes after departure unless reassign/postpone explicitly.
- Active assignment is ended_at IS NULL; no unique partial index exists yet. Lock order row in every assignment-mutating transaction. Add a partial unique index only after cleaning duplicates and approval. Lock order before child rows consistently. Assignment status completed/cancelled requires ended_at, accepted version and acknowledgement timestamp must be both null or both present.
- Report v1 submitted while in_progress; upload evidence/payment afterward as allowed; complete separately. Attachments max six per report (photos/videos/PDF), payment receipt separate. No minimum attachment count assumed. Report values immutable; revise only after rejection; old attachments remain attached to old versions, new version explicitly uploads evidence or copies references with safe retention. Manager review only after job_done and only once for latest report. Attachment changes blocked after decision. Review and attachment mutation use same order lock.
- Latest report version is authoritative for billed amount; sum unique payment IDs across all report versions for actual cash. Reject overpayment by default and require fully paid before closure. A revision that lowers charge below paid total flags overpayment; refund/credit workflow not present in schema, so block closure pending explicit resolution. Payment corrections before close only; no fabricated refunds. Revenue is actual payment amounts by payment created_at, not invoices; corrections affect historical totals because there is no payment event ledger.
- Audit mutation and domain update share PostgreSQL transaction. Never record hashes, tokens, secrets or raw file contents. External storage and notifications cannot be in DB transaction; use staging/compensation and post-commit dispatch. Avoid deleting objects still referenced by history.

## Ranking 3.22
- Origin: order current version service latitude/longitude; fallback to order branch coordinates when service location is missing. Candidate location: technician's current branch; seed values represent city reference points, not real office or GPS.
- Eligible: active technician in same company, not the active assignee for this order. Other currently busy technicians remain eligible; return active_jobs so admin can judge. If requirement is to exclude ALL busy technicians, add explicit filter active_jobs = 0 (not assumed here).
- Weekly jobs: distinct order_id per technician for assignments assigned_at in MY Monday inclusive to next Monday exclusive, excluding cancelled. Not scheduled or completed week. Reassigned cancelled work does not count. Use 0 for no records. Sort after full candidate list (not before pagination).
- Ranking: unknown distances last; unrounded Haversine distance ascending, weekly_jobs ascending, technician ID ascending. This means workload decides ties (typically technicians at same branch), not tradeoffs between branches. Optional future policy: distance bands or weighted score if workload should outweigh small distance differences. No automatic assignment.
- Example: candidates at 3 km with 2 and 5 weekly jobs rank in that order; a candidate at 12 km with 0 jobs ranks afterward. Missing coordinates rank last. Current assignee excluded regardless of score.

## Data integrity gaps and optional behavior
- No service type lookup table; validate against app-configured allowlist, not a fabricated table. No persistent refresh token, notification, outbox, or rate-limit table; implement secure external storage or add migration only after approval. Scheduled reminders disabled until provider/scheduler/dedupe defined.
- Branch transfer changes technician current branch, so historical workload grouped by current branch is not point-in-time branch history. Orders use orders.branch_id for historical branch attribution. No historical status-as-of snapshot is provided; dashboard filters use defined event dates or current snapshots.
- Version uniqueness and FKs are enforced by schema; business rules require RPC row locks. 8-character IDs can collide; handle unique violation with bounded retry for generated IDs only, do not silently retry user-defined duplicate errors.
