select pg_get_functiondef(p.oid) from pg_proc p where proname='daily_reporting_reps';
select id, name, status, code, (select string_agg(b.name||' / '||coalesce(d.name,'-'),'; ') from manager_box mb join boxes b on b.id=mb.box_id left join districts d on d.id=b.district_id where mb.manager_id=m.id and coalesce(mb.valid_to,'infinity')>=current_date) boxes
from managers m where name ilike '%ali ahmed%' or name ilike '%nesma%';
