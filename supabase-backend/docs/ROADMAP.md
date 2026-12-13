> Original planning reference. See the root README and IMPLEMENTATION.md for the implemented behavior and deviations.

# Implementation roadmap

Task links point to the corresponding handler, setup file, or an example of the rule in its owning operation.

## 1. Auth

- [ ] **1.1 Login** — Normalize email; validate lengths without logging credentials. [`POST /auth/login`](../supabase/functions/auth/features/login.ts)
- [ ] **1.2 Logout** — Verify token and current account. [`POST /auth/logout`](../supabase/functions/auth/features/logout.ts)
- [ ] **1.3 Verify Token** — Require Bearer syntax; verify signature with allowed algorithm, issuer, audience, expiry and sub. [`internal`](../supabase/functions/_shared/auth-middleware.ts)
- [ ] **1.4 Get Current User** — Read current active user with branch and company; project safe columns. [`GET /auth/me`](../supabase/functions/auth/features/get-current-user.ts)
- [ ] **1.5 Authorization Middleware** — Reject missing actor. [`internal`](../supabase/functions/_shared/auth-middleware.ts)
- [ ] **1.6 Data Scope Middleware** — Derive company from actor.branch; admin/manager company-wide by proposed policy. [`internal`](../supabase/functions/order/features/get-order-details.ts)
- [ ] **1.7 Change Password** — Rate limit; verify current password; validate new password policy. [`POST /auth/change-password`](../supabase/functions/auth/features/change-password.ts)
- [ ] **1.8 Refresh Token** — Do not implement without dedicated session store or equivalent secure persistence. [`POST /auth/refresh`](../supabase/functions/auth/features/refresh-token.ts)

## 2. Utils

- [ ] **2.1 Database Client** — Initialize trusted client scoped to company_service; never forward user JWT to privileged client. [`internal`](../supabase/functions/admin/index.ts)
- [ ] **2.2 Response Handler** — Return JSON envelope {data,meta} for success or {error:{code,message},request_id} for errors. [`internal`](../supabase/functions/admin/index.ts)
- [ ] **2.3 Error Handler** — Map validation/auth/not-found/conflict/storage/internal errors to stable codes and 400/401/403/404/409/413/500. [`internal`](../supabase/functions/_shared/http-error.ts)
- [ ] **2.4 Request Validator** — Parse expected input once; allowlist keys; validate ID /^[A-F0-9]{8}$/, enum, lengths, decimal money, coordinates and dates. [`internal`](../supabase/functions/order/features/create-order.ts)
- [ ] **2.5 Pagination** — Bound page and limit (max 100); map sort keys to allowed columns. [`internal`](../supabase/functions/_shared/auth-middleware.ts)
- [ ] **2.6 Audit Log Helper** — Derive company from trusted actor/resource; redact password_hash, tokens, credentials and signed URLs. [`internal`](../supabase/functions/_shared/audit-log.ts)
- [ ] **2.7 Storage Setup** — Create private report-attachments and payment-receipts buckets with chosen limits. [`internal / setup`](../supabase/setup/storage.sql)
- [ ] **2.8 Upload File** — Validate byte size and actual file signature/allowed MIME; sanitize filename; generate random object key. [`internal`](../supabase/functions/_shared/upload-file.ts)
- [ ] **2.9 Delete File** — Resolve only known bucket/key; validate ownership and reference count. [`internal`](../supabase/functions/report/features/delete-report-attachment.ts)
- [ ] **2.10 Get File URL** — Resolve approved bucket/key and verify linked row scope. [`internal`](../supabase/functions/report/features/get-report-attachments.ts)
- [ ] **2.11 Date and Time Helper** — Parse ISO timestamps and store UTC. [`internal`](../supabase/functions/dashboard/features/get-technician-workload.ts)
- [ ] **2.12 Calculate Distance** — Reject non-finite or out-of-range coordinates; null means unknown, not zero. [`internal`](../supabase/functions/order/features/get-recommended-technicians.ts)

## 3. Order

- [ ] **3.1 Create Customer** — Validate fields; derive company and created_by from actor. [`POST /order/customers`](../supabase/functions/order/features/create-customer.ts)
- [ ] **3.2 Get Customers** — Filter customers by company; search name/phone; use safe pagination. [`GET /order/customers`](../supabase/functions/order/features/get-customers.ts)
- [ ] **3.3 Update Customer** — Lock scoped customer; update only allowed fields and updated_at. [`PATCH /order/customers/:id`](../supabase/functions/order/features/update-customer.ts)
- [ ] **3.4 Create Order** — Validate branch/customer belong to company; validate amount/schedule. [`POST /order`](../supabase/functions/order/features/create-order.ts)
- [ ] **3.5 Get Orders** — Join orders to current version; scope to company or own assignment; filter technician via EXISTS to avoid duplicates. [`GET /order`](../supabase/functions/order/features/get-orders.ts)
- [ ] **3.6 Get Order Details** — Load scoped order/current version; get assignment history (technician only permitted own rows), latest report and review/payment summary as role permits. [`GET /order/:id`](../supabase/functions/order/features/get-order-details.ts)
- [ ] **3.7 Update Order** — Lock order; check expected version, allowed editable state, scope. [`PATCH /order/:id`](../supabase/functions/order/features/update-order.ts)
- [ ] **3.8 Get Order History** — Check scope; read order_versions sorted by version descending; technician only versions permitted by assignment/current job policy. [`GET /order/:id/versions`](../supabase/functions/order/features/get-order-history.ts)
- [ ] **3.9 Assign Technician** — Lock order; validate transition, current version, active same-company technician and no active assignment. [`POST /order/:id/assign`](../supabase/functions/order/features/assign-technician.ts)
- [ ] **3.10 Reassign Technician** — Lock order and active assignment; reject same technician; only before work begins by default. [`POST /order/:id/reassign`](../supabase/functions/order/features/reassign-technician.ts)
- [ ] **3.11 Get Assigned Jobs** — Use actor.id only; join own assignments to orders/current versions; include schedule and stale acknowledgement flag. [`GET /order/assigned-jobs`](../supabase/functions/order/features/get-assigned-jobs.ts)
- [ ] **3.12 Acknowledge Order** — Lock order/assignment; require version_id equals current_version_id and eligible state. [`POST /order/:id/acknowledge`](../supabase/functions/order/features/acknowledge-order.ts)
- [ ] **3.13 Depart to Location** — Lock order/assignment; require acknowledged current version and assigned state; reject postponed/cancelled. [`POST /order/:id/depart`](../supabase/functions/order/features/depart-to-location.ts)
- [ ] **3.14 Start Job** — Lock order/assignment; require current acknowledgement, departure and assigned state. [`POST /order/:id/start`](../supabase/functions/order/features/start-job.ts)
- [ ] **3.15 Complete Job** — Lock order/assignment; require matching submitted report for current accepted version and in_progress state. [`POST /order/:id/complete`](../supabase/functions/order/features/complete-job.ts)
- [ ] **3.16 Postpone Order** — Lock order; only new/assigned by default; create new order version with changed schedule. [`POST /order/:id/postpone`](../supabase/functions/order/features/postpone-order.ts)
- [ ] **3.17 Resume Order** — Lock order; require postponed and no active assignment; set status new (reassign explicitly). [`POST /order/:id/resume`](../supabase/functions/order/features/resume-order.ts)
- [ ] **3.18 Cancel Order** — Lock order and active assignment; allow new/assigned/postponed by default; in_progress cancellation requires policy. [`POST /order/:id/cancel`](../supabase/functions/order/features/cancel-order.ts)
- [ ] **3.19 Close Order** — Lock order; require reviewed, latest report approved, no newer revision. [`POST /order/:id/close`](../supabase/functions/order/features/close-order.ts)
- [ ] **3.20 Get Order Timeline** — Check scope; combine visible audit events, assignment timestamps, report versions and reviews. [`GET /order/:id/timeline`](../supabase/functions/order/features/get-order-timeline.ts)
- [ ] **3.21 Validate Status Transition** — Check transition matrix in docs/business-rules.md; reject unknown or disallowed transition. [`internal`](../supabase/functions/order/features/assign-technician.ts)
- [ ] **3.22 Get Recommended Technicians** — Fetch scoped order current version and branch; origin=service coordinates if both present, else order branch coordinates; if neither valid return distance unknown. [`GET /order/:id/recommended-technicians`](../supabase/functions/order/features/get-recommended-technicians.ts)

## 4. Report

- [ ] **4.1 Submit Report** — Lock order and assignment; validate report eligibility and accepted version; derive technician name and quoted price from DB. [`POST /report`](../supabase/functions/report/features/submit-report.ts)
- [ ] **4.2 Calculate Final Amount** — Load applicable version in authorized scope; validate extra charges >=0 and decimal precision. [`internal`](../supabase/functions/report/features/calculate-final-amount.ts)
- [ ] **4.3 Get Reports** — Join orders/branches to scope; use highest version per order when latest_only. [`GET /report`](../supabase/functions/report/features/get-reports.ts)
- [ ] **4.4 Get Report Details** — Load scoped report; retrieve associated attachments, payments and reviews; include order-level payment summary for revisions. [`GET /report/:id`](../supabase/functions/report/features/get-report-details.ts)
- [ ] **4.5 Revise Report** — Lock order; require latest report and rejection; disallow closed/cancelled. [`POST /report/:id/revise`](../supabase/functions/report/features/revise-report.ts)
- [ ] **4.6 Get Report History** — Check scope; fetch reports sorted by version descending; attach review status summary for each. [`GET /report/order/:id/history`](../supabase/functions/report/features/get-report-history.ts)
- [ ] **4.7 Upload Report Attachment** — Validate ownership, latest report and editability; reject after manager decision/closure. [`POST /report/:id/attachments`](../supabase/functions/report/features/upload-report-attachment.ts)
- [ ] **4.8 Get Report Attachments** — Check report scope; read metadata; generate signed URL per allowed object. [`GET /report/:id/attachments`](../supabase/functions/report/features/get-report-attachments.ts)
- [ ] **4.9 Delete Report Attachment** — Lock report/order; require editable latest version and attachment belongs to report. [`DELETE /report/:id/attachments/:attachment_id`](../supabase/functions/report/features/delete-report-attachment.ts)
- [ ] **4.10 Record Payment** — Lock order; ensure latest report, valid state and positive numeric(12,2) amount. [`POST /report/:id/payments`](../supabase/functions/report/features/record-payment.ts)
- [ ] **4.11 Upload Payment Receipt** — Check scoped payment and editable state; validate and stage private file. [`POST /report/payments/:id/receipt`](../supabase/functions/report/features/upload-payment-receipt.ts)
- [ ] **4.12 Get Payments** — Check order scope; join payments to reports by order_id; list each payment ID once; technician limited to authorized records. [`GET /report/order/:id/payments`](../supabase/functions/report/features/get-payments.ts)
- [ ] **4.13 Get Payment Summary** — Get highest version report as amount due (not sum of versions); sum distinct payment rows across all report versions. [`GET /report/order/:id/payment-summary`](../supabase/functions/report/features/get-payment-summary.ts)
- [ ] **4.14 Update Payment** — Lock order and payment; reject closed/cancelled; check scope and recompute balance excluding current payment. [`PATCH /report/payments/:id`](../supabase/functions/report/features/update-payment.ts)
- [ ] **4.15 Validate Report Submission** — Require active ownership and accepted version equals report version; initial report in_progress; revision requires latest rejected report and matching completed assignment. [`Submit report`](../supabase/functions/report/features/submit-report.ts) · [`Revise report`](../supabase/functions/report/features/revise-report.ts)

## 5. Review

- [ ] **5.1 Get Pending Reviews** — Select latest report per order; require order job_done and no manager decision on that report. [`GET /review/pending`](../supabase/functions/review/features/get-pending-reviews.ts)
- [ ] **5.2 Get Review Details** — Authorize report company; load order/version, report, attachments, payments and previous decisions via shared report services. [`GET /review/report/:id`](../supabase/functions/review/features/get-review-details.ts)
- [ ] **5.3 Approve Report** — Lock order; validate latest report, job_done and no existing decision. [`POST /review/report/:id/approve`](../supabase/functions/review/features/approve-report.ts)
- [ ] **5.4 Reject Report** — Lock order; validate latest report and pending status; require rejection remarks. [`POST /review/report/:id/reject`](../supabase/functions/review/features/reject-report.ts)
- [ ] **5.5 Get Review History** — Scope order; join reviews through reports; include report version and safe manager details; sort created_at. [`GET /review/order/:id/history`](../supabase/functions/review/features/get-review-history.ts)
- [ ] **5.6 Submit Customer Feedback** — Lock scoped order; require reviewed or closed by proposed policy; derive customer from current version; validate 1..5. [`POST /review/order/:id/feedback`](../supabase/functions/review/features/submit-customer-feedback.ts)
- [ ] **5.7 Get Customer Feedback** — Join feedback to orders; scope company or technician via latest report attribution; apply filters with no duplicate rows. [`GET /review/feedback`](../supabase/functions/review/features/get-customer-feedback.ts)
- [ ] **5.8 Update Customer Feedback** — Lock scoped feedback; validate score; update allowed fields; audit correction reason. [`PATCH /review/order/:id/feedback`](../supabase/functions/review/features/update-customer-feedback.ts)
- [ ] **5.9 Validate Review Eligibility** — The [approve](../supabase/functions/review/features/approve-report.ts) and [reject](../supabase/functions/review/features/reject-report.ts) handlers check the manager's company, order status, and latest report version.

## 6. Admin

- [ ] **6.1 Create User** — Validate branch company and allowed roles; normalize email; ensure unique email; hash password with bcrypt cost 12. [`POST /admin/users`](../supabase/functions/admin/features/create-user.ts)
- [ ] **6.2 Get Users** — Join branches for company scope; use allowlisted filters and explicit safe column selection; never select password_hash for output. [`GET /admin/users`](../supabase/functions/admin/features/get-users.ts)
- [ ] **6.3 Get User Details** — Read scoped user and branch; omit hash and secrets. [`GET /admin/users/:id`](../supabase/functions/admin/features/get-user-details.ts)
- [ ] **6.4 Update User** — Lock scoped user; validate normalized unique email; update safe allowlist and updated_at; audit diff. [`PATCH /admin/users/:id`](../supabase/functions/admin/features/update-user.ts)
- [ ] **6.5 Update User Status** — Lock company/target; reject removal of last active admin; prevent disabling technician with active jobs unless reassigned. [`PATCH /admin/users/:id/status`](../supabase/functions/admin/features/update-user-status.ts)
- [ ] **6.6 Update User Role** — Lock company/target; prevent loss of last active admin; require no active technician assignments for role change. [`PATCH /admin/users/:id/role`](../supabase/functions/admin/features/update-user-role.ts)
- [ ] **6.7 Reset User Password** — Rate limit; verify scope and policy; hash server-side; update timestamp. [`POST /admin/users/:id/reset-password`](../supabase/functions/admin/features/reset-user-password.ts)
- [ ] **6.8 Transfer Technician** — Lock technician; verify active technician and target branch same company; reject active assignments under proposed policy. [`POST /admin/technicians/:id/transfer`](../supabase/functions/admin/features/transfer-technician.ts)
- [ ] **6.9 Get Technicians** — Scope users role technician; aggregate active assignments and weekly distinct noncancelled jobs before join. [`GET /admin/technicians`](../supabase/functions/admin/features/get-technicians.ts)
- [ ] **6.10 Get Technician Details** — Verify scoped technician; return safe profile, branch, assignment history and dashboard metrics with scoped queries. [`GET /admin/technicians/:id`](../supabase/functions/admin/features/get-technician-details.ts)
- [ ] **6.11 Create Branch** — Derive company; validate coordinate pair and fields; insert branch and audit. [`POST /admin/branches`](../supabase/functions/admin/features/create-branch.ts)
- [ ] **6.12 Get Branches** — Filter branches by actor company; return coordinates and safe info. [`GET /admin/branches`](../supabase/functions/admin/features/get-branches.ts)
- [ ] **6.13 Update Branch** — Lock scoped branch; validate fields/pair; update allowed fields and updated_at; audit. [`PATCH /admin/branches/:id`](../supabase/functions/admin/features/update-branch.ts)
- [ ] **6.14 Get Company** — Derive company from actor; read company fields. [`GET /admin/company`](../supabase/functions/admin/features/get-company.ts)
- [ ] **6.15 Update Company** — Lock actor company; validate allowed fields; update and audit. [`PATCH /admin/company`](../supabase/functions/admin/features/update-company.ts)
- [ ] **6.16 Get Audit Logs** — Filter company_id from actor; apply allowlisted filters and date range; redact old data/new data recursively; paginate. [`GET /admin/audit-logs`](../supabase/functions/admin/features/get-audit-logs.ts)

## 7. Dashboard

- [ ] **7.1 Get Dashboard Overview** — Use scoped orders; count orders created in range, current active orders, orders completed in range; sum payments received in range. [`GET /dashboard/overview`](../supabase/functions/dashboard/features/get-dashboard-overview.ts)
- [ ] **7.2 Get Order Statistics** — Filter order creation cohort and company; group current status across all 8 enum values; zero fill missing statuses. [`GET /dashboard/order-status`](../supabase/functions/dashboard/features/get-order-statistics.ts)
- [ ] **7.3 Get Order Trends** — Group order created_at and completed_at separately in MY timezone; generate complete date bucket series. [`GET /dashboard/order-trends`](../supabase/functions/dashboard/features/get-order-trends.ts)
- [ ] **7.4 Get Technician Workload** — List active technician users; aggregate assigned/in_progress current counts and noncancelled distinct jobs assigned in selected MY week. [`GET /dashboard/technician-workload`](../supabase/functions/dashboard/features/get-technician-workload.ts)
- [ ] **7.5 Get Technician Performance** — Aggregate completed assignments by technician and completed_at; compute duration from started_at to completed_at when valid. [`GET /dashboard/technician-performance`](../supabase/functions/dashboard/features/get-technician-performance.ts)
- [ ] **7.6 Get Branch Performance** — Group scoped orders by orders.branch_id; use created_at cohort; count total and completed cohort orders; completion rate=completed/total or null. [`GET /dashboard/branch-performance`](../supabase/functions/dashboard/features/get-branch-performance.ts)
- [ ] **7.7 Get Revenue Statistics** — Join payments->reports->orders; sum each payment once by payments.created_at in MY time; group by period. [`GET /dashboard/revenue`](../supabase/functions/dashboard/features/get-revenue-statistics.ts)
- [ ] **7.8 Get Outstanding Payments** — Use latest report per order and total actual payments across versions; exclude cancelled and unbilled orders; classify unpaid, partial, paid, overpaid. [`GET /dashboard/outstanding`](../supabase/functions/dashboard/features/get-outstanding-payments.ts)
- [ ] **7.9 Get Review Statistics** — Use latest report per order; use its most recent manager decision; pending means job_done with no decision. [`GET /dashboard/review-status`](../supabase/functions/dashboard/features/get-review-statistics.ts)
- [ ] **7.10 Get Customer Satisfaction** — Group customer_feedback by integer score 1..5 and created_at; join orders for scope. [`GET /dashboard/customer-satisfaction`](../supabase/functions/dashboard/features/get-customer-satisfaction.ts)
- [ ] **7.11 Get Service Type Statistics** — Group order creation cohort by current version service_type; separate cash revenue by payment date and current service classification. [`GET /dashboard/service-types`](../supabase/functions/dashboard/features/get-service-type-statistics.ts)
- [ ] **7.12 Get Geographical Distribution** — Retrieve company branch coordinates and current order version service coordinates for created_at cohort. [`GET /dashboard/geography`](../supabase/functions/dashboard/features/get-geographical-distribution.ts)
- [ ] **7.13 Get Recent Activities** — Read company audit logs newest first; branch filter through orders when available; bound limit. [`GET /dashboard/activities`](../supabase/functions/dashboard/features/get-recent-activities.ts)
- [ ] **7.14 Get Technician Dashboard** — Use actor.id only; count own active assignments and completed assignments in range; list upcoming own scheduled jobs; compute valid duration and ratings using own completed attribution. [`GET /dashboard/technician`](../supabase/functions/dashboard/features/get-technician-dashboard.ts)

## 8. Ai

Reserved; intentionally empty.

## 9. Notification (optional)

- [ ] **9.1 Order Assignment Notification** — Load committed assignment and active technician; build minimal job notification; use configured provider and stable dedupe key. [`internal / after commit`](../supabase/notifications/order-assignment-notification.ts)
- [ ] **9.2 Order Modification Notification** — Load latest order and active assignment; if accepted version differs, send re-acknowledgement notice. [`internal / after commit`](../supabase/notifications/order-modification-notification.ts)
- [ ] **9.3 Order Cancellation Notification** — Resolve cancelled order and affected former technician; send cancellation notice once per event. [`internal / after commit`](../supabase/notifications/order-cancellation-notification.ts)
- [ ] **9.4 Report Submission Notification** — Require latest report and job_done before notifying scoped active managers; if initial submission occurs before complete, trigger from completion. [`internal / after commit`](../supabase/notifications/report-submission-notification.ts)
- [ ] **9.5 Review Result Notification** — Load committed review, report technician and safe result; notify technician with report reference and outcome. [`internal / after commit`](../supabase/notifications/review-result-notification.ts)
- [ ] **9.6 Upcoming Job Reminder** — Read active assignments and current version schedules in window; skip cancelled/postponed; send once per job/time window. [`internal / scheduled optional`](../supabase/notifications/upcoming-job-reminder.ts)
- [ ] **9.7 Outstanding Payment Notification** — Use shared outstanding query; notify authorized admins about balance summary only; no customer messaging assumed. [`internal / scheduled optional`](../supabase/notifications/outstanding-payment-notification.ts)
