-- =====================================================================
-- 99: Employee performance report, three extra columns (PM shift, Clinic + Poly Clinic slots of rep_day_shift).
--   Field Days     = PM days the rep went out            (status 'worked')
--   Non Field Days = PM days of Office Work + Activity   (status 'office_work' + 'activity'; leave is not counted)
--   Missing Days   = open PM days with no visit          (status 'missing')
-- Field + Missing = the report's "Actual Day". Same statuses as v_call_rate_report, so the numbers agree with Call Rate.
-- Read only. Safe to re-run.
-- =====================================================================
create or replace function employee_perf_days(p_from date, p_to date)
returns table (rep_id int, field_days int, non_field_days int, missing_days int)
language plpgsql stable security definer set search_path = public as $$
begin
  perform assert_admin();
  return query
  select s.rep_id::int,
         (count(*) filter (where s.status = 'worked'))::int,
         (count(*) filter (where s.status in ('office_work', 'activity')))::int,
         (count(*) filter (where s.status = 'missing'))::int
  from rep_day_shift s
  where s.shift = 'PM' and s.day between p_from and p_to
  group by s.rep_id;
end $$;

revoke all on function employee_perf_days(date, date) from public, anon;
grant execute on function employee_perf_days(date, date) to authenticated;
notify pgrst, 'reload schema';
