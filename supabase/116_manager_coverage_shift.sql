-- 116: Manager Coverage — the list (denominator) follows the selected shift, and the cache is rebuilt.
--   PM shift  = Clinics + Poly Clinics, AM shift = Hospital / AM Center / Distributors, ALL = every non-pharmacy account (as before).
--   Before this the denominator always held every non-pharmacy doctor, so PM-only coverage was divided by the AM accounts too.

create or replace function cover_list_ok(p_acct int, p_shift text) returns boolean
language sql stable set search_path = public as $$
  select p_acct is distinct from acct_type_id('P')
     and case upper(coalesce(p_shift,'ALL'))
           when 'PM' then p_acct in (acct_type_id('C'), acct_type_id('PC'))
           when 'AM' then p_acct is distinct from acct_type_id('C') and p_acct is distinct from acct_type_id('PC')
           else true end
$$;

create or replace function public.manager_coverage(p_from date, p_to date, p_shift text default 'ALL')
returns table(manager_id integer, manager text, rep_id integer, rep_name text, rep_code text, line text, box text, list_doctors integer, covered_doctors integer, coverage_pct numeric, repeat_doctors integer, joint_visits integer, offlist_doctors integer, offlist_visits integer)
language sql stable security definer set search_path to 'public' as $function$
  with pm as (select date_trunc('month', p_from)::date as f, date_trunc('month', p_to)::date as t),
  pairs as (
    select distinct om.rep_id, om.manager_id from org_month om, pm
    where om.month between pm.f and pm.t and om.rep_id is not null and om.manager_id is not null
  ),
  lst as (select ls.rep_id, count(*)::int as n
          from list_snapshot ls
          join pm on ls.month = pm.t
          join doctors d on d.id = ls.doctor_id
          where ls.freq > 0 and cover_list_ok(d.account_type_id, p_shift)
          group by 1),
  cv as (
    select c.rep_id, c.manager_id,
           count(*) filter (where c.in_list)::int as covered_doctors,
           count(*) filter (where c.in_list and c.jv >= 2)::int as repeat_doctors,
           coalesce(sum(c.jv) filter (where c.in_list), 0)::int as joint_visits,
           count(*) filter (where not c.in_list)::int as offlist_doctors,
           coalesce(sum(c.jv) filter (where not c.in_list), 0)::int as offlist_visits
    from (select cc.rep_id, cc.manager_id, cc.doctor_id, bool_or(cc.in_list) as in_list, sum(cc.joint_visits) as jv
          from manager_cover_cache cc, pm
          where cc.month between pm.f and pm.t and (upper(p_shift) = 'ALL' or cc.shift_group = upper(p_shift))
          group by 1, 2, 3) c
    group by 1, 2
  )
  select p.manager_id, mg.name, p.rep_id, r.name, r.code, ln.name, bx.name,
         coalesce(l.n, 0), coalesce(cv.covered_doctors, 0),
         round(coalesce(cv.covered_doctors, 0)::numeric / nullif(l.n, 0), 4),
         coalesce(cv.repeat_doctors, 0), coalesce(cv.joint_visits, 0),
         coalesce(cv.offlist_doctors, 0), coalesce(cv.offlist_visits, 0)
  from pairs p
  join managers mg on mg.id = p.manager_id
  join reps r on r.id = p.rep_id
  left join lst l on l.rep_id = p.rep_id
  left join cv on cv.rep_id = p.rep_id and cv.manager_id = p.manager_id
  left join (select distinct on (om.rep_id) om.rep_id, om.line_id, om.box_id from org_month om, pm
             where om.month between pm.f and pm.t and om.rep_id is not null
             order by om.rep_id, om.month desc) o on o.rep_id = p.rep_id
  left join lines ln on ln.id = o.line_id
  left join boxes bx on bx.id = o.box_id
  where is_admin();
$function$;

create or replace function public.manager_coverage_spec(p_from date, p_to date, p_shift text default 'ALL')
returns table(manager_id integer, manager text, rep_id integer, rep_name text, speciality text, list_doctors integer, covered_doctors integer, coverage_pct numeric, share_pct numeric, joint_visits integer)
language sql stable security definer set search_path to 'public' as $function$
  with pm as (select date_trunc('month', p_from)::date as f, date_trunc('month', p_to)::date as t),
  pairs as (
    select distinct om.rep_id, om.manager_id from org_month om, pm
    where om.month between pm.f and pm.t and om.rep_id is not null and om.manager_id is not null
  ),
  lst as (select ls.rep_id, coalesce(sp.name, 'Unspecified') as spec, count(*)::int as n
          from list_snapshot ls
          join pm on ls.month = pm.t
          join doctors d on d.id = ls.doctor_id
          left join specialities sp on sp.id = d.speciality_id
          where ls.freq > 0 and cover_list_ok(d.account_type_id, p_shift)
          group by 1, 2),
  cv as (
    select c.rep_id, c.manager_id, coalesce(sp.name, 'Unspecified') as spec,
           count(*)::int as covered, sum(c.jv)::int as jv
    from (select cc.rep_id, cc.manager_id, cc.doctor_id, sum(cc.joint_visits) as jv
          from manager_cover_cache cc, pm
          where cc.month between pm.f and pm.t and cc.in_list
            and (upper(p_shift) = 'ALL' or cc.shift_group = upper(p_shift))
          group by 1, 2, 3) c
    join doctors d on d.id = c.doctor_id
    left join specialities sp on sp.id = d.speciality_id
    group by 1, 2, 3
  ),
  allspec as (select rep_id, spec from lst union select rep_id, spec from cv),
  tot as (select rep_id, manager_id, sum(covered) as t from cv group by 1, 2)
  select p.manager_id, mg.name, p.rep_id, r.name, a.spec,
         coalesce(l.n, 0), coalesce(cv.covered, 0),
         round(coalesce(cv.covered, 0)::numeric / nullif(l.n, 0), 4),
         round(coalesce(cv.covered, 0)::numeric / nullif(tt.t, 0), 4),
         coalesce(cv.jv, 0)
  from pairs p
  join managers mg on mg.id = p.manager_id
  join reps r on r.id = p.rep_id
  join allspec a on a.rep_id = p.rep_id
  left join lst l on l.rep_id = p.rep_id and l.spec = a.spec
  left join cv on cv.rep_id = p.rep_id and cv.manager_id = p.manager_id and cv.spec = a.spec
  left join tot tt on tt.rep_id = p.rep_id and tt.manager_id = p.manager_id
  where is_admin();
$function$;

create or replace function public.manager_coverage_doctors(p_from date, p_to date, p_rep integer, p_manager integer, p_shift text default 'ALL')
returns table(doctor_id integer, doctor_name text, account_name text, speciality text, class text, freq integer, joint_visits integer, covered boolean)
language sql stable security definer set search_path to 'public' as $function$
  with pm as (select date_trunc('month', p_from)::date as f, date_trunc('month', p_to)::date as t),
  cv as (select cc.doctor_id, sum(cc.joint_visits)::int as jv
         from manager_cover_cache cc, pm
         where cc.month between pm.f and pm.t and cc.rep_id = p_rep and cc.manager_id = p_manager
           and (upper(p_shift) = 'ALL' or cc.shift_group = upper(p_shift))
         group by 1)
  select d.id, d.doctor_name, d.account_name, coalesce(sp.name, 'Unspecified'), ls.class, ls.freq::int,
         coalesce(cv.jv, 0), cv.doctor_id is not null
  from list_snapshot ls
  join pm on ls.month = pm.t
  join doctors d on d.id = ls.doctor_id
  left join specialities sp on sp.id = d.speciality_id
  left join cv on cv.doctor_id = ls.doctor_id
  where ls.rep_id = p_rep and ls.freq > 0 and cover_list_ok(d.account_type_id, p_shift) and is_admin()
  order by (cv.doctor_id is not null), ls.class, d.doctor_name;
$function$;

-- rebuild the cache: nothing refreshed it after the uploads (Nov and Dec were empty, Oct only partly there)
select refresh_manager_cover(m::date) from generate_series('2026-01-01'::date, '2026-12-01'::date, interval '1 month') m;
