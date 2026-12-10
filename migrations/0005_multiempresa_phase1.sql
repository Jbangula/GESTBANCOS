-- Phase 1: introduce tenant identity while preserving the existing company data.
create table if not exists companies (
  id text primary key,
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now(),
  active boolean not null default true
);

insert into companies (id, slug, name)
values ('company-legacy', 'agente-bancario-bai', 'Agente Bancário BAI')
on conflict (id) do update set slug = excluded.slug;

alter table profiles add column if not exists company_id text;
alter table settings add column if not exists company_id text;
alter table movements add column if not exists company_id text;
alter table reports add column if not exists company_id text;
alter table report_lines add column if not exists company_id text;
alter table reconciliations add column if not exists company_id text;
alter table password_resets add column if not exists company_id text;

update profiles set company_id = 'company-legacy' where company_id is null;
update settings set company_id = 'company-legacy' where company_id is null;
update movements set company_id = 'company-legacy' where company_id is null;
update reports set company_id = 'company-legacy' where company_id is null;
update report_lines set company_id = 'company-legacy' where company_id is null;
update reconciliations set company_id = 'company-legacy' where company_id is null;
update password_resets set company_id = 'company-legacy' where company_id is null;

alter table profiles add constraint profiles_company_fk foreign key (company_id) references companies (id);
alter table settings add constraint settings_company_fk foreign key (company_id) references companies (id);
alter table movements add constraint movements_company_fk foreign key (company_id) references companies (id);
alter table reports add constraint reports_company_fk foreign key (company_id) references companies (id);
alter table report_lines add constraint report_lines_company_fk foreign key (company_id) references companies (id);
alter table reconciliations add constraint reconciliations_company_fk foreign key (company_id) references companies (id);
alter table password_resets add constraint password_resets_company_fk foreign key (company_id) references companies (id);

insert into companies (id, slug, name)
select 'company-' || md5(company_name),
       regexp_replace(lower(company_name), '[^a-z0-9]+', '-', 'g'),
       company_name
from settings
where company_id = 'company-legacy'
  and company_name <> 'Agente Bancário BAI'
on conflict (id) do nothing;

-- The current installation remains in the legacy tenant. Future company creation
-- must write company_id explicitly and use the scoped username index below.
drop index if exists profiles_username_unique_idx;
create unique index if not exists profiles_company_username_unique_idx
  on profiles (company_id, lower(username))
  where username is not null;
create unique index if not exists settings_company_unique_idx on settings (company_id);
create index if not exists companies_slug_idx on companies (slug);
create index if not exists movements_company_idx on movements (company_id, sort_order);
create index if not exists reports_company_date_idx on reports (company_id, business_date desc);
create index if not exists reconciliations_company_date_idx on reconciliations (company_id, business_date desc);
create index if not exists password_resets_company_idx on password_resets (company_id, status, created_at desc);

-- Defensive checks for new writes while the application transitions to scoped queries.
create unique index if not exists reconciliations_company_user_date_idx
  on reconciliations (company_id, user_id, business_date);
