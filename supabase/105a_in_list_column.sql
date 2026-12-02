-- 105a: the column only (fast; run this first)
alter table visits add column if not exists in_list boolean not null default false;
select column_name, data_type from information_schema.columns where table_name = 'visits' and column_name = 'in_list';
