-- Synthetic service records for the current Malaysia-time week. Change company_id
-- to seed another company. Existing records are not replaced on repeat runs.
do $$
declare
  target_company text := 'AB00E430';
  week_start date := date_trunc('week', now() at time zone 'Asia/Kuala_Lumpur')::date;
  branch record;
  tech record;
  admin_id text;
  manager_id text;
  customer_id text;
  customer_name text;
  customer_address text;
  order_id text;
  version_id text;
  assignment_id text;
  report_id text;
  day_number integer;
  job_time timestamptz;
  job_status company_service.order_status;
  price numeric;
  legacy boolean;
begin
  select u.id into admin_id from company_service.users u join company_service.branches b on b.id=u.branch_id
    where b.company_id=target_company and u.role='admin' and u.status='active' order by u.id limit 1;
  select u.id into manager_id from company_service.users u join company_service.branches b on b.id=u.branch_id
    where b.company_id=target_company and u.role='manager' and u.status='active' order by u.id limit 1;
  if admin_id is null then raise exception 'An active company admin is required'; end if;

  for branch in select * from company_service.branches b where b.company_id=target_company and b.latitude is not null and b.longitude is not null loop
    select u.id, u.name into tech from company_service.users u
      where u.branch_id=branch.id and u.role='technician' and u.status='active' order by u.id limit 1;
    customer_id := upper(substr(md5('demo-customer-' || branch.id),1,8));
    customer_name := case branch.name when 'Johor Branch' then 'Amir Rahman' when 'Kuala Lumpur Branch' then 'Siti Aisyah' when 'Pulau Pinang Branch' then 'Mei Ling Tan' when 'Sarawak Branch' then 'Daniel Wong' else 'Nur Farah' end;
    customer_address := case branch.name when 'Johor Branch' then 'Jalan Wong Ah Fook, Johor Bahru' when 'Kuala Lumpur Branch' then 'Jalan Bukit Bintang, Kuala Lumpur' when 'Pulau Pinang Branch' then 'Jalan Burma, George Town' when 'Sarawak Branch' then 'Jalan Padungan, Kuching' else 'Persiaran Raja Muda Musa, Shah Alam' end;
    insert into company_service.customers (id,company_id,name,phone,address,created_by)
      values (customer_id,target_company,customer_name,'0100000000',customer_address,admin_id)
      on conflict (id) do update set name=excluded.name,address=excluded.address
      where company_service.customers.name like 'Demo Customer - %';
    for day_number in 0..6 loop
      order_id := upper(substr(md5('demo-order-' || branch.id || week_start || day_number),1,8));
      version_id := upper(substr(md5('demo-version-' || branch.id || week_start || day_number),1,8));
      assignment_id := upper(substr(md5('demo-assignment-' || branch.id || week_start || day_number),1,8));
      report_id := upper(substr(md5('weekly-report-' || branch.id || week_start || day_number),1,8));
      select exists(select 1 from company_service.order_versions v where v.id=version_id and v.admin_notes='Demo seed data') into legacy;
      if exists(select 1 from company_service.orders o where o.id=order_id) and not legacy then continue; end if;
      job_time := (week_start + day_number + time '10:00') at time zone 'Asia/Kuala_Lumpur';
      price := 120 + day_number * 15;
      job_status := case when tech.id is null then 'new'::company_service.order_status when day_number < 3 and manager_id is not null then 'reviewed'::company_service.order_status when day_number < 4 then 'job_done'::company_service.order_status when day_number=4 then 'in_progress'::company_service.order_status when day_number=5 then 'assigned'::company_service.order_status else 'new'::company_service.order_status end;
      insert into company_service.orders (id,branch_id,created_by,current_version_id,status,created_at,updated_at)
        values(order_id,branch.id,admin_id,version_id,job_status,job_time,job_time) on conflict (id) do nothing;
      insert into company_service.order_versions (id,order_id,customer_id,customer_name,customer_phone,service_address,latitude,longitude,problem_description,service_type,quoted_price,scheduled_at,created_by,created_at)
        values(version_id,order_id,customer_id,customer_name,'0100000000',customer_address,branch.latitude+0.005*(day_number+1),branch.longitude+0.004*(day_number+1),
          (array['Air conditioner is not cooling properly','Routine service and filter cleaning','Water dripping from indoor unit','Unit is making unusual noise'])[1+day_number%4],
          (array['Aircond repair','Aircond servicing','Aircond servicing','Aircond repair'])[1+day_number%4],price,job_time,admin_id,job_time)
        on conflict (id) do update set customer_name=excluded.customer_name,service_address=excluded.service_address,problem_description=excluded.problem_description,service_type=excluded.service_type,quoted_price=excluded.quoted_price,admin_notes=null
        where company_service.order_versions.admin_notes='Demo seed data';
      if legacy then
        update company_service.orders o set status=job_status,completed_at=case when day_number<4 then job_time+interval '90 minutes' end,
          reviewed_by=case when job_status='reviewed' then manager_id end, reviewed_at=case when job_status='reviewed' then job_time+interval '2 hours' end where o.id=order_id;
      elsif day_number<4 and tech.id is not null then
        update company_service.orders o set completed_at=job_time+interval '90 minutes', reviewed_by=case when job_status='reviewed' then manager_id end, reviewed_at=case when job_status='reviewed' then job_time+interval '2 hours' end where o.id=order_id;
      end if;
      if job_status <> 'new' then
        insert into company_service.assignments (id,order_id,assigned_version_id,accepted_version_id,technician_id,assigned_by,status,assigned_at,acknowledged_at,departed_at,started_at,completed_at,ended_at)
        values(assignment_id,order_id,version_id,case when day_number<5 then version_id end,tech.id,admin_id,
          case when day_number<4 then 'completed'::company_service.assignment_status when day_number=4 then 'in_progress'::company_service.assignment_status else 'assigned'::company_service.assignment_status end,
          job_time-interval '1 hour',case when day_number<5 then job_time-interval '30 minutes' end,case when day_number<5 then job_time-interval '15 minutes' end,
          case when day_number<5 then job_time end,case when day_number<4 then job_time+interval '90 minutes' end,case when day_number<4 then job_time+interval '90 minutes' end)
        on conflict (id) do update set status=excluded.status,accepted_version_id=excluded.accepted_version_id,acknowledged_at=excluded.acknowledged_at,departed_at=excluded.departed_at,started_at=excluded.started_at,completed_at=excluded.completed_at,ended_at=excluded.ended_at
        where company_service.assignments.order_id=excluded.order_id;
      end if;
      if day_number<4 and tech.id is not null then
        insert into company_service.reports (id,order_id,order_version_id,assignment_id,technician_id,technician_name,work_done,quoted_price,extra_charges,submitted_at)
        values(report_id,order_id,version_id,assignment_id,tech.id,tech.name,'Cleaned filters and coils, inspected drainage and tested cooling.',price,0,job_time+interval '80 minutes') on conflict do nothing;
        insert into company_service.payments (id,report_id,received_by,amount,payment_method,created_at)
        values(upper(substr(md5('weekly-payment-' || report_id),1,8)),report_id,tech.id,price,'bank_transfer',job_time+interval '90 minutes') on conflict do nothing;
        insert into company_service.customer_feedback (id,order_id,customer_id,score,remarks,created_at)
        values(upper(substr(md5('weekly-feedback-' || order_id),1,8)),order_id,customer_id,case when day_number=1 then 4 else 5 end,'Service completed promptly.',job_time+interval '2 hours') on conflict do nothing;
        if job_status='reviewed' then
          insert into company_service.manager_reviews (id,report_id,manager_id,status,remarks,created_at)
          values(upper(substr(md5('weekly-review-' || report_id),1,8)),report_id,manager_id,'approved','Work reviewed.',job_time+interval '2 hours') on conflict do nothing;
        end if;
      end if;
    end loop;
  end loop;
end $$;
