alter table expenses add column if not exists agent_name text not null default '';
update expenses set agent_name = (select name from "user" where id = expenses.user_id) where agent_name = '';
