-- Granular access permissions and optional access windows.
alter table profiles add column if not exists access_start time;
alter table profiles add column if not exists access_end time;
alter table profiles add column if not exists access_days text default '1,2,3,4,5,6,7';
alter table profiles add column if not exists can_edit_reports boolean default false;
alter table profiles add column if not exists can_delete_reports boolean default false;
alter table profiles add column if not exists can_edit_reconciliations boolean default false;
alter table profiles add column if not exists can_delete_reconciliations boolean default false;
alter table profiles add column if not exists can_manage_movements boolean default false;
alter table profiles add column if not exists can_manage_team boolean default false;
