select current_database() as db, current_user as usr, now() as at;
select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by 1;
