\pset format unaligned
\pset fieldsep '|'
select 'SPEC|'||id||'|'||name from specialities order by id;
select 'ACCT|'||id||'|'||name from account_types order by id;
select 'CLASS|'||coalesce(class,'-')||'|'||count(*) from list_snapshot group by class order by 1;
select 'BOX|'||line_id||'|'||id||'|'||name from boxes order by 1;
select 'TERR|'||line_id||'|'||name from territories order by 1;
select 'BT|'||count(*)||'|'||count(distinct territory_id) from box_territory where valid_to is null;
select 'SNAP|'||line_id||'|'||count(*)||'|'||count(distinct territory_id)||'|'||count(distinct box_id)||'|'||count(distinct brick_id) from list_snapshot where month=(select max(month) from list_snapshot) group by line_id;
