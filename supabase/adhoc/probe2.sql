select table_name, string_agg(column_name||':'||data_type, ', ' order by ordinal_position) cols
from information_schema.columns where table_schema='public'
 and table_name in ('list_snapshot','territory_box_ref','user_roles','plan_requests','doctors','territories','bricks','lines','rep_box','manager_box')
group by 1 order by 1;
select (select count(*) from reps where status='Active') active_reps, (select count(*) from managers where status='Active') active_mgrs,
 (select count(*) from territories) terr, (select count(*) from bricks) bricks, (select count(*) from doctors) doctors,
 (select count(*) from user_roles) roles, (select count(*) from territory_box_ref) tbr;
select * from lines;
select role, count(*) from user_roles group by 1;
