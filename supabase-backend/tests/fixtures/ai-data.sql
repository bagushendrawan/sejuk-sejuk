insert into company_service.companies values ('SEA', 'Company A'), ('SEB', 'Company B');
insert into company_service.branches values ('BR-A', 'SEA', 'North', null, null), ('BR-B', 'SEB', 'South', null, null);
insert into company_service.users (id, branch_id, name, role, status, password_hash) values
    ('bala','BR-A','Bala','technician','active',null), ('ali','BR-A','Ali','technician','active',null),
    ('kumar','BR-A','Kumar','technician','active',null), ('ahmad','BR-A','Ahmad','technician','active',null),
    ('lim','BR-A','Lim','technician','active',null), ('zero','BR-A','Zero','technician','inactive',null),
    ('admin-a','BR-A','Admin','admin','active',null), ('manager','BR-A','Manager','manager','active',null),
    ('admin-b','BR-B','Other admin','admin','active','SYNTHETIC_PASSWORD_SENTINEL'),
    ('tech-b','BR-B','Private technician','technician','active',null),
    ('mgr-b','BR-B','Other manager','manager','active',null);
update company_service.users u set company_id = b.company_id from company_service.branches b where b.id = u.branch_id;
update company_service.users set branch_id = null where role = 'admin';
insert into company_service.orders
select id, 'BR-A', order_no, id, 'job_done', t, t
from (
    select 'now'||n as id, 'NOW-'||n as order_no, '2026-12-07 00:00:00+08'::timestamptz as t from generate_series(1,30) n
    union all select 'prev'||n, 'ORDER'||(1231+n*3), '2026-12-06 23:59:59+08'::timestamptz from generate_series(1,3) n
) s;
update company_service.orders set order_no = 'ORDER1241' where id = 'prev3';
insert into company_service.orders values
    ('private','BR-B','OTHER-TENANT','private','job_done','2026-12-07 00:00:00+08','2026-12-07 00:00:00+08'),
    ('unknown','BR-A','UNKNOWN','unknown','new','2026-12-07 00:00:00+08',null);
insert into company_service.order_versions
select id, id, case id when 'prev1' then 'Cleaning' when 'prev2' then 'Repair' when 'prev3' then 'Gas refill' else 'Servicing' end,
    case when id='unknown' then null else 150 end from company_service.orders;
insert into company_service.assignments
select id, id, case when id='private' then 'tech-b' when id like 'prev%' then 'ali'
    when substring(id,4)::int <= 11 then 'bala' when substring(id,4)::int <= 17 then 'ali'
    when substring(id,4)::int <= 22 then 'kumar' when substring(id,4)::int <= 26 then 'ahmad' else 'lim' end,
    'completed', completed_at - interval '2 hours', completed_at - interval '1 hour', completed_at, completed_at, id, id
from company_service.orders where completed_at is not null;
insert into company_service.assignments values
    ('old','prev1','bala','cancelled','2026-12-05 10:00:00+08',null,null,'2026-12-05 11:00:00+08','prev1',null);
insert into company_service.reports (id, order_id, assignment_id, order_version_id, technician_id, technician_name, quoted_price, extra_charges, work_done, version)
select a.id, a.order_id, a.id, a.order_id, a.technician_id, u.name, 150, case when a.id in ('prev1','prev2') then 300 else 0 end,
    'Servicing complete', 1 from company_service.assignments a join company_service.users u on a.technician_id=u.id where a.status='completed';
insert into company_service.report_attachments values ('photo','prev1','image/png'),('pdf','prev1','application/pdf'),('video','prev1','video/mp4');
insert into company_service.payments (id, report_id, amount, payment_method, created_at, received_by, receipt_url) values
    ('pay1','prev1',100,'cash','2026-12-07 00:00:00+08','ali','http://127.0.0.1:18796/storage/v1/object/authenticated/payment-receipts/SEA/prev1/pay1/12345678-1234-1234-8234-123456789abc'),
    ('pay2','prev1',150,'bank_transfer','2026-12-08 00:00:00+08','ali',null),
    ('pay3','private',999,'cash','2026-12-07 00:00:00+08','tech-b',null);
insert into company_service.customer_feedback values
    ('fr1','prev1',1,'2026-12-07 00:00:00+08'), ('fr2','prev1',5,'2026-12-07 00:00:00+08'), ('fr3','prev2',5,'2026-12-08 00:00:00+08');
insert into company_service.manager_reviews values ('mr1','prev1','Reviewed at site','2026-12-08 00:00:00+08');
