-- Off-list visits: every visit row now says whether its doctor / account is on the list.
--   rep row      : in_list = matched (the doctor is on THIS rep's list that month)
--   manager row  : with a rep row (same visit_key) -> in_list when the rep's own row is; without one (a single manager visit)
--                  -> in_list when the doctor is on any rep's list that month
-- visits_set_in_list() is called at the end of process_visits_month, so every upload keeps it current.

alter table visits add column if not exists in_list boolean not null default false;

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

-- process_visits_month = the live definition + the in_list step before the summary
create or replace function public.process_visits_month(p_month date)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare v_end date := (p_month + interval '1 month')::date; r jsonb;
begin
  perform assert_admin();
  if not is_month_start(p_month) then raise exception 'month must be the first day of a month'; end if;

  update visits set doctor_id = null, match_status = 'not_in_list'
   where visit_date >= p_month and visit_date < v_end;

  -- one CRM account (CODE) can belong to different people over time (e.g. 1C0800: Ahmed Askar until 31 Aug, Botros Alfons from 1 Sep)
  update visits v set manager_id = m.id
    from managers m
   where v.visit_date >= p_month and v.visit_date < v_end and v.manager_id is not null
     and m.code = v.owner_code
     and v.owner_code in (select code from manager_code_history);
  update visits v set manager_id = h.manager_id
    from manager_code_history h
   where v.visit_date >= p_month and v.visit_date < v_end and v.manager_id is not null
     and v.owner_code = h.code and v.visit_date between h.valid_from and coalesce(h.valid_to, 'infinity');

  -- 1) resolve the ID -> doctors.id
  update visits v set doctor_id = d.id
    from doctors d
   where v.visit_date >= p_month and v.visit_date < v_end
     and v.doctor_ext_id is not null and v.account_ext_id is not null and v.account_type_id is not null
     and d.account_type_id = v.account_type_id and d.account_id = v.account_ext_id and d.doctor_ext_id = v.doctor_ext_id;

  -- 2) rep rows: in this rep's list this month?
  update visits v set match_status = 'matched'
    from list_snapshot ls
   where v.visit_date >= p_month and v.visit_date < v_end
     and v.rep_id is not null and v.doctor_id is not null
     and ls.month = p_month and ls.doctor_id = v.doctor_id and ls.rep_id = v.rep_id;

  -- 3) the list sometimes holds the same doctor twice under two IDs: if the linked ID is not in the rep's list
  --    but a duplicate (same type + same doctor name + same account name) is, use that one
  update visits v set doctor_id = x.alt, match_status = 'matched'
    from (select distinct on (v2.id) v2.id, d2.id as alt
            from visits v2
            join doctors d1 on d1.id = v2.doctor_id
            join doctors d2 on d2.account_type_id = d1.account_type_id and d2.name_norm = d1.name_norm
                           and d2.account_norm is not distinct from d1.account_norm and d2.id <> d1.id
            join list_snapshot ls on ls.month = p_month and ls.doctor_id = d2.id and ls.rep_id = v2.rep_id
           where v2.visit_date >= p_month and v2.visit_date < v_end
             and v2.rep_id is not null and v2.match_status = 'not_in_list' and v2.doctor_id is not null
           order by v2.id, d2.id) x
   where v.id = x.id;

  -- 4) manager rows
  update visits set match_status = 'matched'
   where visit_date >= p_month and visit_date < v_end and manager_id is not null and doctor_id is not null;

  update visits v set territory_id = (
      select t.id from territories t
       where t.line_id = any (person_lines(v.rep_id, v.manager_id, v.visit_date))
         and (t.name_norm = norm_name(v.territory_raw)
              or exists (select 1 from territory_aliases a
                          where a.territory_id = t.id and a.alias_norm = norm_name(v.territory_raw)))
       limit 1)
   where v.visit_date >= p_month and v.visit_date < v_end;

  update visits set visit_key = case
        when visit_type = 'D' then 'D|' || visit_date || '|' || shift || '|' || coalesce(acc_type_code,'') || '|' || coalesce(doctor_ext_id, norm_name(doctor_raw), '') || '|' || coalesce(account_ext_id, norm_name(account_raw), '')
        else 'S|' || id end
   where visit_date >= p_month and visit_date < v_end;

  -- non-field staff (NSM / PM / TM / FT / SD) have no box, so their territory comes from the rep they were with
  update visits m set territory_id = x.territory_id
    from (select distinct on (m2.id) m2.id, r.territory_id
            from visits m2
            join visits r on r.visit_key = m2.visit_key and r.rep_id is not null and r.territory_id is not null
           where m2.manager_id is not null and m2.territory_id is null
             and m2.visit_date >= p_month and m2.visit_date < v_end
           order by m2.id, r.id) x
   where m.id = x.id;

  -- on the list or not (needs the final visit_key: manager rows follow their rep row)
  perform visits_set_in_list(p_month, v_end - 1);

  select jsonb_build_object(
     'rows', count(*), 'unique_visits', count(distinct visit_key),
     'matched', count(*) filter (where match_status = 'matched'),
     'not_in_list', count(*) filter (where match_status = 'not_in_list'),
     'off_list', count(*) filter (where not in_list),
     'unlinked', count(*) filter (where doctor_id is null),
     'no_territory', count(*) filter (where territory_id is null),
     'rep_rows', count(*) filter (where rep_id is not null),
     'manager_rows', count(*) filter (where manager_id is not null))
    into r from visits where visit_date >= p_month and visit_date < v_end;
  return r;
end $function$;

-- (the fill of the months already loaded is 105b_backfill_in_list.sql: run it in small batches)
select column_name from information_schema.columns where table_name = 'visits' and column_name = 'in_list';
