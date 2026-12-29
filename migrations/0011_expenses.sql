create table if not exists expenses (
  id text primary key,
  company_id text not null,
  user_id text not null,
  business_date date not null,
  account_number text not null default '',
  description text not null default '',
  amount numeric not null default 0,
  note text not null default '',
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now()
);

create index if not exists idx_expenses_company_date on expenses(company_id, business_date);
create index if not exists idx_expenses_user on expenses(company_id, user_id);
