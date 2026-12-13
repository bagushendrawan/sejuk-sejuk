alter table company_service.users add column company_id varchar(8);
update company_service.users u set company_id = b.company_id
from company_service.branches b where b.id = u.branch_id;
alter table company_service.users alter column company_id set not null;
alter table company_service.users add constraint users_company_id_fkey
  foreign key (company_id) references company_service.companies(id);
alter table company_service.branches add constraint branches_id_company_id_key unique (id, company_id);
alter table company_service.users add constraint users_branch_company_fkey
  foreign key (branch_id, company_id) references company_service.branches(id, company_id);
alter table company_service.users alter column branch_id drop not null;
update company_service.users set branch_id = null where role = 'admin';
alter table company_service.users add constraint users_role_branch_check
  check ((role = 'admin' and branch_id is null) or (role <> 'admin' and branch_id is not null));
alter table company_service.customers alter column address drop not null;
