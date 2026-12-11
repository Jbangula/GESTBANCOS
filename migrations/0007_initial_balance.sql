-- Initial balance configured per user and reused by new reconciliations.
alter table profiles add column if not exists initial_balance numeric(14, 2) not null default 0;
