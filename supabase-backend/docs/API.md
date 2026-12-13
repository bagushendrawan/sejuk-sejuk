> Original planning reference. See the root README and IMPLEMENTATION.md for the implemented behavior and deviations.

# API route plan

Base: `/functions/v1/<module>`. Paths in table are relative to `/functions/v1`; all endpoints are proposed. `internal` tasks are not HTTP routes. Static paths must take precedence over dynamic `:id` paths. Protected requests use `Authorization: Bearer <app JWT>`; use the project publishable key only if needed by gateway/client, never a privileged key.

| Task | Method & path | Access | Input | Output |
|---|---|---|---|---|
| 1.1 | POST /auth/login | Public; rate limited | email, password | user safe fields, access_token, expires_in |
| 1.2 | POST /auth/logout | Authenticated | Bearer token | logged_out: true; revocation mode |
| 1.4 | GET /auth/me | Authenticated | ActorContext | user, branch, company |
| 1.7 | POST /auth/change-password | Authenticated | current_password, new_password | changed: true |
| 1.8 | POST /auth/refresh | Optional; valid refresh session | refresh_token | 501 until session persistence added; then token pair |
| 3.1 | POST /order/customers | Admin | name, phone, address | customer |
| 3.2 | GET /order/customers | Admin, manager | search, pagination | customers, meta |
| 3.3 | PATCH /order/customers/:id | Admin | name?, phone?, address? | customer |
| 3.4 | POST /order | Admin | branch_id, customer_id, service_address, coordinates?, problem_description, service_type, quoted_price, schedule?, notes? | order, current_version |
| 3.5 | GET /order | Admin, manager, technician scoped | status, branch, technician, date range, search, page | orders, meta |
| 3.6 | GET /order/:id | Admin, manager, assigned technician | order_id | order, current_version, assignments, report, payment_summary |
| 3.7 | PATCH /order/:id | Admin | changes, change_reason, expected_version_id | order, new_version |
| 3.8 | GET /order/:id/versions | Admin, manager, assigned technician scoped | order_id | versions |
| 3.9 | POST /order/:id/assign | Admin | technician_id, expected_version_id | assignment, order status |
| 3.10 | POST /order/:id/reassign | Admin | technician_id, reason, expected_version_id | old_assignment, new_assignment |
| 3.11 | GET /order/assigned-jobs | Technician | status, date range, pagination | jobs, meta |
| 3.12 | POST /order/:id/acknowledge | Active assigned technician | version_id | assignment, acknowledged version |
| 3.13 | POST /order/:id/depart | Active assigned technician | order_id | assignment |
| 3.14 | POST /order/:id/start | Active assigned technician | order_id | assignment, order status |
| 3.15 | POST /order/:id/complete | Assigned technician | order_id | order, assignment |
| 3.16 | POST /order/:id/postpone | Admin | scheduled_at, due_at?, reason, expected_version_id | order, version |
| 3.17 | POST /order/:id/resume | Admin | order_id | order |
| 3.18 | POST /order/:id/cancel | Admin | reason | order |
| 3.19 | POST /order/:id/close | Admin | order_id | order |
| 3.20 | GET /order/:id/timeline | Admin, manager, assigned technician scoped | order_id | events [{type,at,actor,summary}] |
| 3.22 | GET /order/:id/recommended-technicians | Admin | order_id, page, limit | ranked technicians [{id,name,branch_id,branch_name,distance_km,weekly_jobs,active_jobs}], week, location_source, meta |
| 4.1 | POST /report | Assigned technician | order_id, work_done, extra_charges, extra_charges_description?, remarks?, expected_version_id | report |
| 4.3 | GET /report | Admin, manager, technician scoped | date range, technician, branch, latest_only=true, page | reports, meta |
| 4.4 | GET /report/:id | Admin, manager, report technician | report_id | report, attachments, payments, reviews, summary |
| 4.5 | POST /report/:id/revise | Original report technician | work_done, extra_charges, remarks?, revision_reason, expected_report_id | new_report |
| 4.6 | GET /report/order/:id/history | Admin, manager, technician scoped | order_id | versions |
| 4.7 | POST /report/:id/attachments | Report technician; editable report | multipart file | attachment |
| 4.8 | GET /report/:id/attachments | Admin, manager, report technician | report_id | attachments |
| 4.9 | DELETE /report/:id/attachments/:attachment_id | Report technician; editable report | report_id, attachment_id | deleted, cleanup_pending |
| 4.10 | POST /report/:id/payments | Admin or report technician | amount, payment_method, remarks? | payment, summary |
| 4.11 | POST /report/payments/:id/receipt | Admin or authorized receiving technician | multipart file | payment receipt metadata |
| 4.12 | GET /report/order/:id/payments | Admin, manager, assigned technician scoped | order_id, page | payments, meta |
| 4.13 | GET /report/order/:id/payment-summary | Admin, manager, assigned technician scoped | order_id | final_amount,total_paid,outstanding,overpaid,currency |
| 4.14 | PATCH /report/payments/:id | Admin | amount?, payment_method?, remarks?, reason | payment, summary |
| 5.1 | GET /review/pending | Manager | branch, date range, page | reports, meta |
| 5.2 | GET /review/report/:id | Manager | report_id | review context |
| 5.3 | POST /review/report/:id/approve | Manager | remarks?, expected_report_id | review, order |
| 5.4 | POST /review/report/:id/reject | Manager | remarks, expected_report_id | review, order |
| 5.5 | GET /review/order/:id/history | Admin, manager, report technician scoped | order_id | reviews |
| 5.6 | POST /review/order/:id/feedback | Admin recording on behalf of customer | score, remarks? | feedback |
| 5.7 | GET /review/feedback | Admin, manager, technician scoped | order_id?, technician?, branch?, score?, page | feedback, meta |
| 5.8 | PATCH /review/order/:id/feedback | Admin | score?, remarks?, reason | feedback |
| 6.1 | POST /admin/users | Admin | name,email,phone?,branch_id,role,password | safe user |
| 6.2 | GET /admin/users | Admin | role,branch,status,search,page | users, meta |
| 6.3 | GET /admin/users/:id | Admin | user_id | user |
| 6.4 | PATCH /admin/users/:id | Admin | name?,email?,phone? | user |
| 6.5 | PATCH /admin/users/:id/status | Admin | status,reason | user |
| 6.6 | PATCH /admin/users/:id/role | Admin | role,reason | user |
| 6.7 | POST /admin/users/:id/reset-password | Admin | new_password | reset:true |
| 6.8 | POST /admin/technicians/:id/transfer | Admin | branch_id,reason | user |
| 6.9 | GET /admin/technicians | Admin, manager | branch,status,search,page | technicians, meta |
| 6.10 | GET /admin/technicians/:id | Admin, manager | technician_id,date range | profile, workload, performance |
| 6.11 | POST /admin/branches | Admin | name,address,state?,district?,latitude?,longitude? | branch |
| 6.12 | GET /admin/branches | Admin, manager | search,page | branches, meta |
| 6.13 | PATCH /admin/branches/:id | Admin | name?,address?,state?,district?,coordinates? | branch |
| 6.14 | GET /admin/company | Admin, manager | ActorContext | company |
| 6.15 | PATCH /admin/company | Admin | name?,description? | company |
| 6.16 | GET /admin/audit-logs | Admin, manager (read-only proposed) | actor_id,action,entity_type,order_id,date range,page | logs, meta |
| 7.1 | GET /dashboard/overview | Admin, manager | from,to,branch_id? | KPI cards; see widget contract |
| 7.2 | GET /dashboard/order-status | Admin, manager | from,to,branch_id? | Pie; see widget contract |
| 7.3 | GET /dashboard/order-trends | Admin, manager | from,to,branch_id?,granularity=day | Line; see widget contract |
| 7.4 | GET /dashboard/technician-workload | Admin, manager | branch_id?,week_date? | Grouped bar; see widget contract |
| 7.5 | GET /dashboard/technician-performance | Admin, manager | from,to,branch_id?,technician_id? | Bar; see widget contract |
| 7.6 | GET /dashboard/branch-performance | Admin, manager | from,to | Grouped bar; see widget contract |
| 7.7 | GET /dashboard/revenue | Admin, manager | from,to,branch_id?,granularity=month | Line; see widget contract |
| 7.8 | GET /dashboard/outstanding | Admin, manager | branch_id?,as_of? (current only) | Stacked bar; see widget contract |
| 7.9 | GET /dashboard/review-status | Admin, manager | branch_id?,from?,to? | Doughnut; see widget contract |
| 7.10 | GET /dashboard/customer-satisfaction | Admin, manager | from,to,branch_id? | Histogram (discrete 1–5 bins); see widget contract |
| 7.11 | GET /dashboard/service-types | Admin, manager | from,to,branch_id? | Bar; see widget contract |
| 7.12 | GET /dashboard/geography | Admin, manager | from,to,branch_id?,status? | Map; see widget contract |
| 7.13 | GET /dashboard/activities | Admin, manager | limit=20,branch_id? | Timeline; see widget contract |
| 7.14 | GET /dashboard/technician | Technician | from,to | KPI cards + table; see widget contract |
