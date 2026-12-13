-- Apply after Schema V7. Credentials are provisioned separately.
create schema ai_service;
create schema ai_analytics;
revoke all on schema ai_service, ai_analytics from public;

create role sejuk_ai_reader nologin noinherit;
grant usage on schema ai_analytics to sejuk_ai_reader;
alter role sejuk_ai_reader set default_transaction_read_only = on;
alter role sejuk_ai_reader set statement_timeout = '5s';
alter role sejuk_ai_reader set search_path = pg_catalog;
alter role sejuk_ai_reader set timezone = 'Asia/Kuala_Lumpur';

-- Derive the existing key types directly from Schema V7.
create table ai_service.workflow_analyses as
select id as report_id from company_service.reports with no data;
alter table ai_service.workflow_analyses
    alter column report_id set not null,
    add foreign key (report_id) references company_service.reports(id),
    add column id uuid primary key default gen_random_uuid(),
    add column fingerprint text not null,
    add column status text not null check (status in ('processing', 'completed', 'failed')),
    add column risk_level text check (risk_level in ('none', 'low', 'medium', 'high')),
    add column model text not null,
    add column evidence jsonb not null,
    add column error_message text,
    add column created_at timestamptz not null default now(),
    add column completed_at timestamptz,
    add unique (report_id, fingerprint);

create table ai_service.workflow_findings as
select id as reviewed_by from company_service.users with no data;
alter table ai_service.workflow_findings
    add foreign key (reviewed_by) references company_service.users(id),
    add column id uuid primary key default gen_random_uuid(),
    add column analysis_id uuid not null references ai_service.workflow_analyses(id),
    add column type text not null check (type in (
        'excessive_final_amount', 'missing_service_photos', 'unjustified_extra_charges',
        'inconsistent_service_details', 'abnormal_job_duration', 'payment_discrepancy',
        'incomplete_report', 'invalid_amount', 'inconsistent_timestamps', 'other'
    )),
    add column severity text not null check (severity in ('low', 'medium', 'high')),
    add column description text not null,
    add column recommendation text not null,
    add column status text not null default 'pending' check (status in ('pending', 'resolved', 'dismissed')),
    add column remarks text,
    add column reviewed_at timestamptz,
    add column created_at timestamptz not null default now(),
    add unique (analysis_id, type);

create table ai_service.document_extractions as
select c.id as company_id, u.id as uploaded_by, u.id as confirmed_by, p.id as payment_id
from company_service.companies c cross join company_service.users u cross join company_service.payments p with no data;
alter table ai_service.document_extractions
    alter column company_id set not null,
    alter column uploaded_by set not null,
    alter column payment_id set not null,
    add foreign key (company_id) references company_service.companies(id),
    add foreign key (uploaded_by) references company_service.users(id),
    add foreign key (confirmed_by) references company_service.users(id),
    add foreign key (payment_id) references company_service.payments(id),
    add column id uuid primary key default gen_random_uuid(),
    add column object_path text not null,
    add column extracted_data jsonb,
    add column confirmed_data jsonb,
    add column status text not null check (status in ('processing', 'extracted', 'confirmed', 'rejected', 'failed')),
    add column model text not null,
    add column error_message text,
    add column created_at timestamptz not null default now(),
    add column confirmed_at timestamptz,
    add unique (payment_id, object_path, uploaded_by);

create table ai_service.request_budget (
    company_id text primary key,
    window_start timestamptz not null,
    requests integer not null
);

-- Only application-authenticated, transaction-local context is accepted.
-- The runtime never executes model SQL and does not expose a session-setting operation.
create view ai_analytics.v_assignments with (security_barrier = true) as
select b.company_id::text as company_id, a.id::text as assignment_id, o.id::text as order_id,
       o.order_no::text as order_no, a.technician_id::text as technician_id, u.name as technician_name,
       o.branch_id::text as branch_id, b.name as branch_name, v.service_type,
       a.status::text as assignment_status, a.assigned_at, a.started_at, a.completed_at, a.ended_at,
       extract(epoch from a.completed_at - a.started_at) / 60 as duration_minutes,
       a.ended_at is null as is_active
from company_service.assignments a
join company_service.orders o on o.id = a.order_id
join company_service.branches b on b.id = o.branch_id
join company_service.users u on u.id = a.technician_id
left join company_service.order_versions v on v.id = coalesce(a.accepted_version_id, a.assigned_version_id)
where b.company_id::text = nullif(current_setting('sejuk_ai.company_id', true), '');

create view ai_analytics.v_jobs with (security_barrier = true) as
select b.company_id::text as company_id, o.id::text as order_id, o.order_no::text as order_no,
       o.status::text as order_status, v.service_type, b.id::text as branch_id, b.name as branch_name,
       coalesce(r.technician_id, a.technician_id)::text as technician_id,
       coalesce(r.technician_name, u.name) as technician_name,
       case when r.id is not null then r.quoted_price else v.quoted_price end as quoted_price,
       r.extra_charges, r.final_amount, coalesce(p.total_paid, 0) as total_paid,
       case when r.final_amount is null then null when p.total_paid > r.final_amount then 'overpaid'
            when coalesce(p.total_paid, 0) = r.final_amount then 'paid'
            when p.total_paid > 0 then 'partial' else 'unpaid' end as payment_status,
       o.created_at, a.assigned_at, a.started_at, o.completed_at,
       extract(epoch from a.completed_at - a.started_at) / 60 as duration_minutes,
       case when r.id is not null then f.photo_count end as photo_count,
       case when r.id is not null then f.attachment_count end as attachment_count
from company_service.orders o
join company_service.branches b on b.id = o.branch_id
left join lateral (
    select id, order_version_id, assignment_id, technician_id, technician_name, quoted_price, extra_charges, final_amount
    from company_service.reports where order_id = o.id order by version desc, id desc limit 1
) r on true
left join company_service.order_versions v on v.id = coalesce(r.order_version_id, o.current_version_id)
left join lateral (
    select x.technician_id, x.assigned_at, x.started_at, x.completed_at
    from company_service.assignments x where x.order_id = o.id and (r.id is null or x.id = r.assignment_id)
    order by (x.ended_at is null) desc, (x.status::text = 'completed') desc, x.assigned_at desc, x.id desc limit 1
) a on true
left join company_service.users u on u.id = a.technician_id
left join lateral (
    select sum(p.amount) as total_paid from company_service.payments p
    join company_service.reports paid_report on paid_report.id = p.report_id where paid_report.order_id = o.id
) p on true
left join lateral (
    select count(*) as attachment_count, count(*) filter (where mime_type like 'image/%') as photo_count
    from company_service.report_attachments where report_id = r.id
) f on true
where b.company_id::text = nullif(current_setting('sejuk_ai.company_id', true), '');

create view ai_analytics.v_technicians with (security_barrier = true) as
select b.company_id::text as company_id, u.id::text as technician_id, u.name as technician_name,
       b.id::text as branch_id, b.name as branch_name, u.status::text as status,
       b.latitude as branch_latitude, b.longitude as branch_longitude,
       a.current_assigned_jobs, a.current_in_progress_jobs
from company_service.users u
join company_service.branches b on b.id = u.branch_id
cross join lateral (
    select count(distinct order_id) filter (where assignment_status = 'assigned') as current_assigned_jobs,
           count(distinct order_id) filter (where assignment_status = 'in_progress') as current_in_progress_jobs
    from ai_analytics.v_assignments where technician_id = u.id::text and is_active
) a
where u.role = 'technician' and b.company_id::text = nullif(current_setting('sejuk_ai.company_id', true), '');

create view ai_analytics.v_payments with (security_barrier = true) as
select b.company_id::text as company_id, p.id::text as payment_id, o.id::text as order_id, o.order_no::text as order_no,
       r.id::text as report_id, r.technician_id::text as technician_id, r.technician_name,
       b.id::text as branch_id, b.name as branch_name, v.service_type,
       p.payment_method::text as payment_method, p.amount as payment_amount, p.created_at as payment_date
from company_service.payments p
join company_service.reports r on r.id = p.report_id
join company_service.orders o on o.id = r.order_id
join company_service.branches b on b.id = o.branch_id
left join company_service.order_versions v on v.id = r.order_version_id
where b.company_id::text = nullif(current_setting('sejuk_ai.company_id', true), '');

create view ai_analytics.v_reviews with (security_barrier = true) as
select j.company_id, f.id::text as review_id, j.order_id, j.order_no, j.technician_id, j.technician_name,
       j.branch_id, j.branch_name, j.service_type, f.score as customer_rating, f.created_at as reviewed_at
from company_service.customer_feedback f join ai_analytics.v_jobs j on j.order_id = f.order_id::text;

create view ai_analytics.v_workflow_alerts with (security_barrier = true) as
select b.company_id::text as company_id, f.id as alert_id, o.id::text as order_id, o.order_no::text as order_no,
       r.id::text as report_id, f.type, f.severity, f.status as review_status, f.created_at
from company_service.orders o
join company_service.branches b on b.id = o.branch_id
join lateral (select id from company_service.reports where order_id = o.id order by version desc, id desc limit 1) r on true
join lateral (
    select id from ai_service.workflow_analyses where report_id = r.id and status = 'completed'
    order by completed_at desc, id desc limit 1
) a on true
join ai_service.workflow_findings f on f.analysis_id = a.id
where b.company_id::text = nullif(current_setting('sejuk_ai.company_id', true), '');

comment on view ai_analytics.v_jobs is 'One row per order. Billed amount and photos use the latest report revision; cash sums all revisions.';
comment on view ai_analytics.v_assignments is 'One row per assignment, including ended history. Completion uses the actual completed status and timestamp.';
comment on view ai_analytics.v_technicians is 'Current roster, including technicians with zero assignments. Pending counts use current active assignments.';
comment on view ai_analytics.v_payments is 'One row per recorded payment. Revenue uses payment creation time, MYR, and report attribution.';
comment on view ai_analytics.v_reviews is 'One row per customer feedback record. No manager score exists.';
comment on view ai_analytics.v_workflow_alerts is 'One row per finding from the latest successful analysis of the current report revision.';

revoke all on all tables in schema ai_service, ai_analytics from public;
grant select on ai_analytics.v_jobs, ai_analytics.v_assignments, ai_analytics.v_technicians,
    ai_analytics.v_payments, ai_analytics.v_reviews, ai_analytics.v_workflow_alerts to sejuk_ai_reader;
