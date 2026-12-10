-- Daily Reporting: a district manager who is no longer Active (Resigned, ...) shows as "Vacant <district> <line>"
-- (e.g. "Vacant Delta West CIRA 3") instead of his name. Only the manager joins changed: they now require status = 'Active'.
create or replace function public.daily_reporting_reps(p_line smallint default null, p_month date default null)
returns table(line_id smallint, line_name text, rep_id integer, rep_name text, rep_norm text, rep_code text, status text, district text, district_manager text, box_name text)
language sql stable security definer set search_path to 'public' as $function$
  with last_org as (
    select distinct on (om.rep_id) om.rep_id, om.line_id, om.box_id, om.manager_id, om.month
      from org_month om
     where om.rep_id is not null and om.month <= coalesce(date_trunc('month', p_month)::date, date_trunc('month', current_date)::date)
       and (p_line is null or om.line_id = p_line)
     order by om.rep_id, om.month desc)
  select lo.line_id, ln.name, r.id, r.name, norm_name(r.name), r.code, r.status,
         bd.district,
         coalesce(dm.name,
                  case when bd.district is not null then 'Vacant ' || bd.district || ' ' || ln.name end,
                  mg.name, 'Vacant manager'),
         b.name
    from last_org lo
    join reps r on r.id = lo.rep_id
    join lines ln on ln.id = lo.line_id
    left join boxes b on b.id = lo.box_id
    left join box_district bd on bd.box_id = lo.box_id
    left join district_manager dmx on dmx.line_id = lo.line_id and dmx.district = bd.district
    left join managers dm on dm.id = dmx.manager_id and dm.status = 'Active'
    left join managers mg on mg.id = lo.manager_id and mg.status = 'Active'
   where is_admin()
   order by ln.name, 8, 9, r.name;
$function$;

select 'daily_reporting_reps: resigned managers now show as Vacant' as result;
