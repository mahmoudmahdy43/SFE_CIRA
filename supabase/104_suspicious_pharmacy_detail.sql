-- Run in the Supabase SQL Editor (no data changes).
-- =====================================================================
-- SFE Hub | 104_suspicious_pharmacy_detail.sql   (run AFTER 103; fixes "Could not choose the best candidate function")
-- 1) removes the extra suspicious_cluster_detail_v2(integer, ...) that 103 had created next to the real one (the call was ambiguous);
-- 2) redefines the REAL function (p_rep bigint ... p_decimals) exactly as it is in the database, with only two changes:
--      - the line  "and x.shift_group <> 'PHARMACY'"  is removed (the p_shifts list decides, so 'PHARMACY' can be picked);
--      - the Shift text of an account visited in several shifts lists them ('AM/PHARMACY') instead of one at random.
-- Safe to re-run.
-- =====================================================================
drop function if exists suspicious_cluster_detail_v2(integer, numeric, numeric, date, date, text[], text);

create or replace function public.suspicious_cluster_detail_v2(p_rep bigint, p_cell_lat numeric, p_cell_lng numeric, p_from date, p_to date, p_shifts text[] default array['PM'::text, 'AM'::text], p_visit_filter text default 'all'::text, p_decimals integer default 3)
 returns table(account_key text, account_ext_id text, account_name text, acc_type_code text, shift_group text, doctors integer, visits integer, double_visits integer, single_visits integer, first_visit date, last_visit date, avg_deviation_m numeric, acc_lat numeric, acc_lng numeric, pattern text, visit_log jsonb)
 language sql
 stable
as $function$
  with base as (
    select distinct on (x.visit_key, x.visit_date)
           x.visit_key, x.visit_date, x.visit_time, x.doctor_id, x.shift_group, x.acc_type_code,
           x.account_ext_id, x.account_raw, x.deviation_m, x.acc_lat, x.acc_lng,
           coalesce(x.account_type_id::text,'') || ':' || coalesce(x.account_ext_id, x.account_raw) as acct,
           (select min(m.manager_id) from visits m
             where m.visit_key = x.visit_key and m.visit_date = x.visit_date and m.manager_id is not null) as mgr_id
    from visits x
    where x.rep_id = p_rep and x.visit_date >= p_from and x.visit_date < p_to
      and x.shift_group = any(p_shifts)
      and round(x.dev_lat::numeric, p_decimals) = p_cell_lat
      and round(x.dev_lng::numeric, p_decimals) = p_cell_lng
    order by x.visit_key, x.visit_date, x.visit_time
  ),
  f as (
    select b.*, mg.name as mgr_name
    from base b left join managers mg on mg.id = b.mgr_id
    where p_visit_filter = 'all'
       or (p_visit_filter = 'double' and b.mgr_id is not null)
       or (p_visit_filter = 'single' and b.mgr_id is null)
  )
  select f.acct, max(f.account_ext_id)::text, max(f.account_raw)::text, max(f.acc_type_code)::text, string_agg(distinct f.shift_group, '/' order by f.shift_group)::text,
         count(distinct f.doctor_id)::int, count(*)::int,
         count(*) filter (where f.mgr_id is not null)::int, count(*) filter (where f.mgr_id is null)::int,
         min(f.visit_date), max(f.visit_date),
         round(avg(f.deviation_m)::numeric),
         round(avg(f.acc_lat)::numeric, 6), round(avg(f.acc_lng)::numeric, 6),
         case when avg(f.deviation_m) <= 300 then 'Account registered at this point'
              else 'Visit logged here, account ~' || round(avg(f.deviation_m)/1000)::int || ' km away' end,
         jsonb_agg(jsonb_build_object('d', f.visit_date, 't', f.visit_time, 'dbl', f.mgr_id is not null, 'mgr', f.mgr_name)
                   order by f.visit_date, f.visit_time)
  from f
  group by f.acct
  order by count(*) filter (where f.mgr_id is not null) desc, count(*) desc, max(f.account_raw);
$function$;

notify pgrst, 'reload schema';

select proname, pg_get_function_identity_arguments(oid) as args from pg_proc where proname = 'suspicious_cluster_detail_v2';
