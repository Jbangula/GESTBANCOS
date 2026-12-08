-- Agency operations: profiles, tariff, reports, reconciliation.

create table if not exists settings (
  id int primary key check (id = 1),
  company_name text not null,
  claim_open boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into settings (id, company_name)
values (1, 'Agente Bancário BAI')
on conflict (id) do nothing;

create table if not exists profiles (
  user_id text primary key references "user" (id) on delete cascade,
  role text not null check (role in ('admin', 'supervisor', 'agente')),
  password_is_initial boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists movements (
  id text primary key,
  name text not null,
  group_name text not null,
  payer text not null check (payer in ('BAI', 'AB', 'MISTO')),
  unit_value numeric(14, 2) not null,
  sort_order int not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into movements (id, name, group_name, payer, unit_value, sort_order) values
  ('abertura-conta', 'Abertura de conta', 'Contas e canais', 'BAI', 200, 10),
  ('adesao-baidirecto', 'Adesão ao Baidirecto', 'Contas e canais', 'BAI', 200, 20),
  ('deposito-numerario', 'Depósito de numerário', 'Numerário', 'AB', 200, 30),
  ('levantamento-numerario', 'Levantamento de numerário', 'Numerário', 'AB', 200, 40),
  ('atribuicao-cartao', 'Atribuição cartão de débito Multicaixa', 'Cartões Multicaixa', 'BAI', 200, 50),
  ('substituicao-caducidade', 'Substituição do cartão de débito Multicaixa (caducidade)', 'Cartões Multicaixa', 'BAI', 200, 60),
  ('substituicao-outros', 'Substituição do cartão de débito Multicaixa (outros motivos)', 'Cartões Multicaixa', 'BAI', 200, 70),
  ('cancelamento-cartao', 'Cancelamento do cartão de débito Multicaixa', 'Cartões Multicaixa', 'BAI', 200, 80),
  ('transferencia-intra', 'Transferência intrabancária', 'Transferências', 'AB', 200, 90),
  ('transferencia-stc', 'Transferência interbancária – STC', 'Transferências', 'AB', 200, 100),
  ('remessa-envio-num', 'Envio de remessa de valores em numerário', 'Remessas', 'AB', 200, 110),
  ('remessa-envio-debito', 'Envio de remessa de valores débito em conta', 'Remessas', 'AB', 200, 120),
  ('remessa-recepcao', 'Recepção de remessa de valores em numerário', 'Remessas', 'AB', 200, 130),
  ('pagamento-num', 'Pagamento de serviços em numerário', 'Pagamentos e consultas', 'AB', 200, 140),
  ('pagamento-debito', 'Pagamento de serviços débito em conta', 'Pagamentos e consultas', 'AB', 200, 150),
  ('consulta-saldo', 'Consulta de saldo', 'Pagamentos e consultas', 'AB', 200, 160),
  ('reimpressao', 'Reimpressão de recibos', 'Pagamentos e consultas', 'MISTO', 200, 170),
  ('estorno', 'Estorno e anulações', 'Regularizações', 'MISTO', 200, 180)
on conflict (id) do nothing;

create table if not exists reports (
  id text primary key,
  user_id text not null references "user" (id) on delete cascade,
  business_date date not null,
  recipient_email text not null default '',
  physical_value numeric(14, 2),
  note text not null default '',
  status text not null check (status in ('rascunho', 'enviado')),
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edited_by text
);

create index if not exists reports_user_date_idx on reports (user_id, business_date desc);
create index if not exists reports_date_idx on reports (business_date desc);

create table if not exists report_lines (
  id text primary key,
  report_id text not null references reports (id) on delete cascade,
  movement_id text not null references movements (id),
  quantity int not null check (quantity >= 0),
  unit_value_snapshot numeric(14, 2) not null,
  payer_snapshot text not null,
  name_snapshot text not null
);

create index if not exists report_lines_report_idx on report_lines (report_id);

create table if not exists reconciliations (
  id text primary key,
  user_id text not null references "user" (id) on delete cascade,
  business_date date not null,
  valor_inicial numeric(14, 2) not null,
  valor_em_mao numeric(14, 2) not null,
  valor_em_conta numeric(14, 2) not null,
  note text not null default '',
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, business_date)
);

create index if not exists reconciliations_date_idx on reconciliations (business_date desc);

create table if not exists password_resets (
  id text primary key,
  email text not null,
  status text not null default 'pendente' check (status in ('pendente', 'concluido')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists password_resets_status_idx on password_resets (status, created_at desc);
