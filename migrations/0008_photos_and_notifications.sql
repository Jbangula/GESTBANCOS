-- Optional photos attached to reports and negative balance notifications.

create table if not exists report_photos (
  id text primary key,
  company_id text not null,
  report_id text not null references reports (id) on delete cascade,
  file_name text not null,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes int not null check (size_bytes > 0 and size_bytes <= 2097152),
  data_url text not null,
  created_by text not null,
  created_at timestamptz not null default now()
);

create index if not exists report_photos_report_idx on report_photos (report_id, created_at asc);

create table if not exists notifications (
  id text primary key,
  company_id text not null,
  user_id text not null references "user" (id) on delete cascade,
  kind text not null check (kind in ('saldo_negativo', 'geral')),
  title text not null,
  message text not null,
  related_date date,
  related_agent_id text,
  difference numeric(14, 2),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_idx on notifications (company_id, user_id, created_at desc);
