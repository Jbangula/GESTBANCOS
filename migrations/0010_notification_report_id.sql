-- Optional link from report notifications to the exact submitted report.
alter table notifications add column if not exists related_report_id text;
