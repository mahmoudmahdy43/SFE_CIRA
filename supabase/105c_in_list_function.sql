-- 105c: the helper that fills the column (run after 105a)
create or replace function visits_set_in_list(p_from date, p_to date) returns integer
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update visits set in_list = false where visit_date between p_from and p_to and in_list;

  update visits set in_list = true
   where visit_date between p_from and p_to and rep_id is not null and match_status = 'matched';

  update visits m set in_list = true
    from (select distinct m2.id
            from visits m2
            join visits r on r.visit_key = m2.visit_key and r.rep_id is not null and r.match_status = 'matched'
           where m2.manager_id is not null and m2.rep_id is null and m2.visit_date between p_from and p_to) x
   where m.id = x.id;

  update visits m set in_list = true
   where m.visit_date between p_from and p_to and m.manager_id is not null and m.rep_id is null and m.doctor_id is not null
     and not exists (select 1 from visits r where r.visit_key = m.visit_key and r.rep_id is not null)
     and exists (select 1 from list_snapshot ls where ls.month = date_trunc('month', m.visit_date)::date and ls.doctor_id = m.doctor_id);

  select count(*) into n from visits where visit_date between p_from and p_to and in_list;
  return n;
end $$;
revoke all on function visits_set_in_list(date, date) from public, anon, authenticated;

select proname from pg_proc where proname = 'visits_set_in_list';
