-- Off-list visit counts for the reports. Each function answers "how many visits went to accounts that are NOT on the list",
-- by shift, with the same counting basis as the report it feeds (distinct visit_key). security invoker: the caller's RLS applies.

-- per rep (Employee performance, Call Rate, KPI by Rep, Visits Statistics)
create or replace function offlist_rep_range(p_from date, p_to date)
returns table (rep_id integer, offlist_am integer, offlist_pm integer, offlist_pharmacy integer, offlist_total integer)
language sql stable set search_path = public as $$
  select v.rep_id::int,
         (count(distinct v.visit_key) filter (where v.shift_group = 'AM'))::int,
         (count(distinct v.visit_key) filter (where v.shift_group = 'PM'))::int,
         (count(distinct v.visit_key) filter (where v.shift_group = 'PHARMACY'))::int,
         (count(distinct v.visit_key))::int
    from visits v
   where v.rep_id is not null and not v.in_list and v.visit_date between p_from and p_to
   group by v.rep_id;
$$;

-- per manager / staff member (Managers)
create or replace function offlist_manager_range(p_from date, p_to date)
returns table (manager_id integer, offlist_am integer, offlist_pm integer, offlist_pharmacy integer, offlist_total integer)
language sql stable set search_path = public as $$
  select v.manager_id::int,
         (count(distinct v.visit_key) filter (where v.shift_group = 'AM'))::int,
         (count(distinct v.visit_key) filter (where v.shift_group = 'PM'))::int,
         (count(distinct v.visit_key) filter (where v.shift_group = 'PHARMACY'))::int,
         (count(distinct v.visit_key))::int
    from visits v
   where v.manager_id is not null and not v.in_list and v.visit_date between p_from and p_to
   group by v.manager_id;
$$;

-- per manager x rep x day, joint visits only (Manager Joint Days): the manager row and the rep row share the visit_key
create or replace function offlist_joint_range(p_from date, p_to date)
returns table (manager_id integer, rep_id integer, day date, offlist_am integer, offlist_pm integer, offlist_pharmacy integer, offlist_total integer)
language sql stable set search_path = public as $$
  select m.manager_id::int, r.rep_id::int, m.visit_date,
         (count(distinct m.visit_key) filter (where r.shift_group = 'AM'))::int,
         (count(distinct m.visit_key) filter (where r.shift_group = 'PM'))::int,
         (count(distinct m.visit_key) filter (where r.shift_group = 'PHARMACY'))::int,
         (count(distinct m.visit_key))::int
    from visits m
    join visits r on r.visit_key = m.visit_key and r.visit_date = m.visit_date and r.rep_id is not null
   where m.manager_id is not null and not r.in_list and m.visit_date between p_from and p_to
   group by m.manager_id, r.rep_id, m.visit_date;
$$;

grant execute on function offlist_rep_range(date, date), offlist_manager_range(date, date), offlist_joint_range(date, date) to authenticated;

-- sanity check: November, company level
select (select sum(offlist_total) from offlist_rep_range(date '2026-11-01', date '2026-11-30'))     as rep_offlist_visits,
       (select count(distinct visit_key) from visits where rep_id is not null and visit_date between date '2026-11-01' and date '2026-11-30') as rep_total_visits,
       (select sum(offlist_total) from offlist_manager_range(date '2026-11-01', date '2026-11-30')) as manager_offlist_visits;
