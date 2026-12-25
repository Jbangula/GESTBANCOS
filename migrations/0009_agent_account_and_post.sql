-- Agent account number and post/station configured in Settings.
alter table profiles add column if not exists account_number text not null default '';
alter table profiles add column if not exists agent_post text not null default '';
