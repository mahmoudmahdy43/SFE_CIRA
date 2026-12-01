-- =====================================================================
-- 102: Visits Statistics report (Reports -> Visits Statistics). One row per rep AND per shift (AM / PM / PH) for any day range.
--   Visits   = distinct visits (visit_key) of the rep in that shift group (PH = shift_group 'PHARMACY').
--   Planned  = those with visit_root 'Planned'   (also exported as Achieved);   Direct = visit_root 'Direct'.
--   Double   = the visit also has a manager row (same visit_key);                Single = the rest.
--   Days (rep_day_shift, so they agree with Call Rate):
--     working = slots, vac = leave, ow = office work, act = activity, field = days with visits, missing = open days with none.
--     AM uses the AM slots, PM the PM slots. PH (pharmacy) counts HALF a day per open slot (AM and PM), so:
--       OW / Activity / leave in one shift -> the day counts 0.5 (the other shift is open); the whole day closed -> 0;
--       Thursday (no PM slot) -> 0.5.  worked / missing by ph_status (a pharmacy visit that day), exactly like Call Rate.
-- Identity (territory, manager, line) comes from the rep's org row of the latest month inside the range.
-- Read only, admin only. Safe to re-run.
-- =====================================================================
drop function if exists visits_statistics_range(date, date);
create function visits_statistics_range(p_from date, p_to date)
returns table (
  rep_id int, line_id int, line_name text, manager_id int, manager text, box text, rep_code text, rep_name text, hire_date date,
  shift text, visits int, planned int, direct int, single_v int, double_v int,
  working numeric, vac numeric, ow numeric, act numeric, field numeric, missing numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_admin();
  return query
  with org as (
    select distinct on (o.rep_id) o.rep_id, o.line_id, o.manager_id, o.manager, o.box
    from v_rep_org_month o
    where o.month between date_trunc('month', p_from)::date and date_trunc('month', p_to)::date
    order by o.rep_id, o.month desc
  ),
  mk as (select distinct m.visit_key from visits m where m.manager_id is not null and m.visit_date between p_from and p_to),
  vv as (
    select v.rep_id,
           case when coalesce(v.shift_group, v.shift) = 'PHARMACY' then 'PH' else coalesce(v.shift_group, v.shift) end as sh,
           v.visit_key, bool_or(lower(v.visit_root) = 'planned') as is_planned, bool_or(lower(v.visit_root) = 'direct') as is_direct
    from visits v
    where v.rep_id is not null and v.visit_date between p_from and p_to
    group by 1, 2, 3
  ),
  vs as (
    select vv.rep_id, vv.sh,
           count(*)::int as visits,
           (count(*) filter (where vv.is_planned))::int as planned,
           (count(*) filter (where vv.is_direct))::int as direct,
           (count(*) filter (where mk.visit_key is null))::int as single_v,
           (count(*) filter (where mk.visit_key is not null))::int as double_v
    from vv left join mk on mk.visit_key = vv.visit_key
    group by 1, 2
  ),
  ds as (
    select s.rep_id, x.sh,
           -- PH = both slots at half weight
           (count(*))::numeric / case when x.sh = 'PH' then 2 else 1 end as working,
           (count(*) filter (where s.status = 'leave'))::numeric / case when x.sh = 'PH' then 2 else 1 end as vac,
           (count(*) filter (where s.status = 'office_work'))::numeric / case when x.sh = 'PH' then 2 else 1 end as ow,
           (count(*) filter (where s.status = 'activity'))::numeric / case when x.sh = 'PH' then 2 else 1 end as act,
           (count(*) filter (where case when x.sh = 'PH' then s.ph_status = 'worked' else s.status = 'worked' end))::numeric / case when x.sh = 'PH' then 2 else 1 end as field,
           (count(*) filter (where case when x.sh = 'PH' then s.ph_status = 'missing' else s.status = 'missing' end))::numeric / case when x.sh = 'PH' then 2 else 1 end as missing
    from rep_day_shift s
    join (values ('AM', 'AM'), ('PM', 'PM'), ('AM', 'PH'), ('PM', 'PH')) x(src, sh) on x.src = s.shift
    where s.day between p_from and p_to
    group by 1, 2
  )
  select r.id::int, org.line_id::int, l.name::text, org.manager_id::int, org.manager::text, org.box::text, r.code::text, r.name::text, r.hire_date,
         sh.sh::text,
         coalesce(vs.visits, 0), coalesce(vs.planned, 0), coalesce(vs.direct, 0), coalesce(vs.single_v, 0), coalesce(vs.double_v, 0),
         coalesce(ds.working, 0), coalesce(ds.vac, 0), coalesce(ds.ow, 0), coalesce(ds.act, 0), coalesce(ds.field, 0), coalesce(ds.missing, 0)
  from org
  join reps r on r.id = org.rep_id
  left join lines l on l.id = org.line_id
  cross join (values ('AM'), ('PM'), ('PH')) sh(sh)
  left join vs on vs.rep_id = r.id and vs.sh = sh.sh
  left join ds on ds.rep_id = r.id and ds.sh = sh.sh;
end $$;

revoke all on function visits_statistics_range(date, date) from public, anon;
grant execute on function visits_statistics_range(date, date) to authenticated;
notify pgrst, 'reload schema';
