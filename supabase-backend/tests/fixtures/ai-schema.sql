-- Disposable fixture reconstructed from the Schema V7 inventory and handlers.
create schema company_service;
comment on schema company_service is 'Sejuk AI disposable verification fixture';
create table company_service.companies (id varchar(8) primary key, name text);
create table company_service.branches (
    id varchar(8) primary key, company_id varchar(8) references company_service.companies,
    name text, latitude numeric, longitude numeric
);
create table company_service.users (
    id varchar(8) primary key, branch_id varchar(8) references company_service.branches,
    name text, role text, status text, password_hash text, company_id varchar(8) references company_service.companies
);
create table company_service.orders (
    id varchar(8) primary key, branch_id varchar(8) references company_service.branches,
    order_no text, current_version_id varchar(8), status text, created_at timestamptz, completed_at timestamptz
);
create table company_service.order_versions (
    id varchar(8) primary key, order_id varchar(8) references company_service.orders,
    service_type text, quoted_price numeric(12,2)
);
create table company_service.assignments (
    id varchar(8) primary key, order_id varchar(8) references company_service.orders,
    technician_id varchar(8) references company_service.users, status text,
    assigned_at timestamptz, started_at timestamptz, completed_at timestamptz, ended_at timestamptz,
    assigned_version_id varchar(8), accepted_version_id varchar(8)
);
create table company_service.reports (
    id varchar(8) primary key, order_id varchar(8) references company_service.orders,
    assignment_id varchar(8) references company_service.assignments, order_version_id varchar(8),
    technician_id varchar(8) references company_service.users, technician_name text,
    quoted_price numeric(12,2), extra_charges numeric(12,2), extra_charges_description text, work_done text,
    final_amount numeric(12,2) generated always as (quoted_price + extra_charges) stored, version integer
);
create table company_service.report_attachments (id varchar(8) primary key, report_id varchar(8), mime_type text);
create type company_service.payment_method as enum ('cash', 'bank_transfer', 'e_wallet', 'other');
create table company_service.payments (
    id varchar(8) primary key, report_id varchar(8) references company_service.reports,
    amount numeric(12,2), payment_method company_service.payment_method, created_at timestamptz,
    received_by varchar(8), receipt_url text, remarks text
);
create table company_service.customer_feedback (
    id varchar(8) primary key, order_id varchar(8) references company_service.orders, score integer, created_at timestamptz
);
create table company_service.manager_reviews (
    id varchar(8) primary key, report_id varchar(8) references company_service.reports, remarks text, created_at timestamptz
);
create table company_service.audit_logs (
    id uuid primary key default gen_random_uuid(), company_id varchar(8), actor_id varchar(8), actor_type text,
    action text, entity_type text, entity_id text, order_id varchar(8), old_data jsonb, new_data jsonb, metadata jsonb, description text, created_at timestamptz default now()
);
