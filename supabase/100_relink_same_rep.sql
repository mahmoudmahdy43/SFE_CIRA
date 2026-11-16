-- =====================================================================
-- SFE Hub | 100_relink_same_rep.sql
-- Links the visits that relink_strict (94) left UNLINKED only because the Territory/Box name of the visit differs from the
-- list row, when it is clearly the rep's own doctor:
--   * the visit has no link yet,
--   * Account type + Account name + Doctor name match ONE doctor,
--   * that doctor is in the list of the SAME month and SAME line,
--   * and the list row belongs to the SAME rep who made the visit (rep of the visit, or of its territory for a manager row).
-- Territory / Box / Brick are ignored. Nothing already linked is touched. Doctors with several candidates stay unlinked.
--
-- USAGE (admin, SQL Editor):
--   select relink_same_rep(date '2026-11-01');                -- DRY RUN, nothing written
--   select relink_same_rep(date '2026-11-01', null, true);    -- APPLY
-- After APPLY:  select process_visits_month(date '2026-11-01');  select refresh_month(date '2026-11-01');  select refresh_joint_days(date '2026-11-01');
-- =====================================================================
create or replace function relink_same_rep(p_month date, p_line smallint default null, p_apply boolean default false)
returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_total int; v_link int; v_left int; v_upd int := 0; v_sample jsonb;
begin
  perform assert_admin();
  if p_month <> date_trunc('month', p_month)::date then raise exception 'p_month must be the first day of a month'; end if;
  drop table if exists _sv; drop table if exists _sc; drop table if exists _sp;

  -- only visits that are NOT linked yet
  create temp table _sv on commit drop as
  select row_number() over (order by v.id)::int as i, v.id as visit_id, v.batch_id, v.crm_id, v.visit_date,
         date_trunc('month', v.visit_date)::date as month, v.account_type_id, v.territory_raw, v.brick_raw, v.account_raw,
         case when v.doctor_raw ~ '\(\s*\).*\(\s*\)' then regexp_replace(v.doctor_raw, '\(\s*\).*$', '') else v.doctor_raw end as doctor_raw,
         (regexp_match(v.crm_id, '/([0-9]+)/(AM|PM)$'))[1]::smallint as line_id,
         v.rep_id as rep_hint, null::int as territory_id
    from visits v
   where v.visit_date >= p_month and v.visit_date < (p_month + interval '1 month')::date
     and v.doctor_ext_id is null
     and v.doctor_raw is not null and v.account_raw is not null and v.account_type_id is not null
     and v.crm_id ~ '/[0-9]+/(AM|PM)$'
     and (p_line is null or v.crm_id ~ ('/' || p_line::text || '/(AM|PM)$'));

  update _sv x set territory_id = (select t.id from territories t
       where t.line_id = x.line_id and (t.name_norm = norm_name(x.territory_raw)
          or exists (select 1 from territory_aliases a where a.territory_id = t.id and a.alias_norm = norm_name(x.territory_raw))) limit 1) where true;
  update _sv x set rep_hint = om.rep_id from org_month om
   where x.rep_hint is null and om.month = x.month and om.territory_id = x.territory_id and om.rep_id is not null;
  select count(*) into v_total from _sv;

  -- candidates: names match, doctor is in the list of the month + line, and the list row is the visiting rep's
  create temp table _sc on commit drop as
  select distinct x.i, d.id as doctor_pk, d.account_id, d.doctor_ext_id
    from _sv x
    join doctors d on d.account_type_id = x.account_type_id
                  and d.name_ar = ar_norm(regexp_replace(x.doctor_raw, '^[\s-]+', ''))
                  and d.account_ar is not distinct from ar_norm(regexp_replace(x.account_raw, '^[\s-]+', ''))
    join list_snapshot ls on ls.month = x.month and ls.doctor_id = d.id and ls.line_id = x.line_id
   where x.rep_hint is not null and ls.rep_id = x.rep_hint;

  create temp table _sp (i int primary key, account_id text, doctor_ext_id text, method text) on commit drop;
  insert into _sp select c.i, c.account_id, c.doctor_ext_id, 'same_rep'
    from _sc c where (select count(*) from _sc q where q.i = c.i) = 1;

  select count(*) into v_link from _sp;
  v_left := v_total - v_link;

  select coalesce(jsonb_agg(s), '[]'::jsonb) into v_sample from (
    select jsonb_build_object('visit_id', x.visit_id, 'date', x.visit_date, 'territory', x.territory_raw, 'brick', x.brick_raw,
                              'account', x.account_raw) as s
      from _sv x join _sp k on k.i = x.i order by x.visit_id limit 40) y;

  if p_apply then
    update visits v set account_ext_id = k.account_id, doctor_ext_id = k.doctor_ext_id, link_method = k.method
      from _sp k join _sv x on x.i = k.i
     where v.batch_id = x.batch_id and (v.crm_id = x.crm_id or v.crm_id like x.crm_id || '/s%')
       and v.doctor_ext_id is null;
    get diagnostics v_upd = row_count;
  end if;

  return jsonb_build_object('mode', case when p_apply then 'APPLIED' else 'DRY RUN (nothing written)' end,
    'month', p_month, 'unlinked_visits_checked', v_total, 'would_link_same_rep', v_link, 'stay_unlinked', v_left,
    'rows_updated', v_upd, 'sample', v_sample,
    'next', case when p_apply then 'run process_visits_month, refresh_month, refresh_joint_days' else 'review, then run again with p_apply = true' end);
end $$;

revoke execute on function relink_same_rep(date, smallint, boolean) from public, anon;
grant execute on function relink_same_rep(date, smallint, boolean) to authenticated;
notify pgrst, 'reload schema';
