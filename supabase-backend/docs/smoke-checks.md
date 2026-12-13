# Suggested acceptance checks per feature (not executed)

- Auth: valid technician login; invalid password; inactive user; missing/expired/forged JWT; wrong role; cross-company ID; no hash in response or audit; bootstrap admin/manager. Verify unknown login cannot create invalid audit row.
- Utils: malformed body, invalid ID, zero coordinates, null coordinates, invalid latitude, same point distance 0, symmetry, 1 degree latitude about 111.2 km, antipodal distance about 20,015 km; private file URL expires; reject unauthorized files and invalid type; stable pagination.
- Order: create order+version transaction rolls back both on failure; concurrent assignment only one active; version changes force acknowledgement; stale version rejected; invalid transition rejected; reassign retains old assignment; postponement/resume; rank excludes own current assignee and inactive users, handles null coordinates, Monday boundary and cancelled jobs; paginate after ranking.
- Report: client-supplied quoted price ignored/rejected; generated total exact; concurrent uploads cannot exceed six; duplicate report version rejected; payment summary across revisions does not double count; reject overpayment; attachment mutation after review blocked; rollback audit if write fails.
- Review: no review before job_done; reject latest only; concurrent duplicate review blocked; rejected version immutable; approved status updates order atomically; feedback unique per order and scores 1–5; unauthorized roles rejected.
- Admin: no cross-company changes; no last-admin removal; no password hash; branch transfer with active jobs blocked; audit changes correctly redacted.
- Dashboard: no data yields empty rows or zero count buckets and null averages; correct MY boundary; payments counted once; rating bins all five; GeoJSON longitude first; permissions and point cap; validate each widget against examples.
- Notification: no dispatch before commit; provider disabled safely; failures do not undo committed operations; dedupe retries when durable store exists.
- AI: intentionally no routes, no secrets, no implementation.
