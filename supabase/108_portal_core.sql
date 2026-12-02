-- Rep Portal core: requests table + RPCs. Reps/DMs reach data ONLY through these functions.
create table if not exists portal_requests (
  id            bigint generated always as identity primary key,
  kind          text not null check (kind in ('add','deactivate','edit')),
  status        text not null default 'pending' check (status in ('pending','approved','rejected','done')),
  rep_id        int  not null references reps(id),
  line_id       smallint,
  box_id        int,
  account_type  text,
  doctor_name   text,
  account_name  text,
  address       text,
  phone         text,
  territory     text,
  brick         text,
  speciality    text,
  class         text,
  notes         text,
  doctor_id     int references doctors(id),
  changes       jsonb,
  reason        text,
  created_at    timestamptz not null default now(),
  manager_id    int,
  decided_at    timestamptz,
  decision_note text,
  done_at       timestamptz
);
create index if not exists portal_requests_rep_ix on portal_requests (rep_id, created_at desc);
create index if not exists portal_requests_status_ix on portal_requests (status);
alter table portal_requests enable row level security;   -- no policies: RPC access only

-- current box of a rep
create or replace function portal_rep_box(p_rep int) returns int
language sql stable security definer set search_path = public as $$
  select box_id from rep_box where rep_id = p_rep and coalesce(valid_to,'infinity') >= current_date
  order by valid_from desc limit 1
$$;

-- who am I + everything the forms need
create or replace function portal_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_rep int := my_rep_id(); v_mgr int := my_manager_id(); r jsonb;
begin
  if is_admin() then
    return jsonb_build_object('role','admin','name','SFE');
  elsif v_mgr is not null then
    select jsonb_build_object('role','dm','manager_id',m.id,'name',m.name,'code',m.code) into r from managers m where m.id = v_mgr;
    return r;
  elsif v_rep is not null then
    select jsonb_build_object('role','rep','rep_id',rp.id,'name',rp.name,'code',rp.code,
      'box_id', b.id, 'box', b.name, 'line_id', b.line_id, 'line', l.name,
      'territories', coalesce((
        select jsonb_agg(jsonb_build_object('name', t.name, 'bricks', (
            select coalesce(jsonb_agg(g.brick_name order by g.brick_name), '[]'::jsonb)
            from portal_geo g where g.line_id = b.line_id and g.territory_name = t.name)) order by t.name)
        from box_territory bt join territories t on t.id = bt.territory_id
        where bt.box_id = b.id and coalesce(bt.valid_to,'infinity') >= current_date), '[]'::jsonb))
    into r
    from reps rp
    left join boxes b on b.id = portal_rep_box(rp.id)
    left join lines l on l.id = b.line_id
    where rp.id = v_rep;
    return r;
  end if;
  return null;
end $$;

create or replace function portal_lookups() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'specialities', (select jsonb_agg(name order by name) from portal_ref where kind='speciality'),
    'account_types', (select jsonb_agg(name order by crm_id) from portal_ref where kind='account_type'),
    'classes', jsonb_build_array('A','B','C'))
$$;

-- the rep's own doctors (for deactivate / edit)
create or replace function portal_my_doctors(p_q text default '') returns table(
  doctor_id int, doctor_name text, account_name text, account_type text, speciality text, class text, brick text)
language sql stable security definer set search_path = public as $$
  select d.id, d.doctor_name, d.account_name, at.name, sp.name, s.class, b.name
  from list_snapshot s
  join doctors d on d.id = s.doctor_id
  left join account_types at on at.id = d.account_type_id
  left join specialities sp on sp.id = d.speciality_id
  left join bricks b on b.id = s.brick_id
  where s.month = (select max(month) from list_snapshot) and s.rep_id = my_rep_id()
    and (coalesce(p_q,'') = '' or d.doctor_name ilike '%'||p_q||'%' or d.account_name ilike '%'||p_q||'%')
  order by d.doctor_name limit 60
$$;

create or replace function portal_submit(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_rep int := my_rep_id(); v_box int; v_line smallint; v_kind text := p->>'kind'; v_id bigint;
        v_name text := btrim(coalesce(p->>'doctor_name',''));
        v_terr text := btrim(coalesce(p->>'territory','')); v_brick text := btrim(coalesce(p->>'brick',''));
begin
  if v_rep is null then raise exception 'reps only'; end if;
  v_box := portal_rep_box(v_rep);
  select line_id into v_line from boxes where id = v_box;
  if v_kind = 'add' then
    if v_name = '' or btrim(coalesce(p->>'address','')) = '' or btrim(coalesce(p->>'phone','')) = ''
       or v_terr = '' or v_brick = '' or coalesce(p->>'speciality','') = '' or coalesce(p->>'class','') = ''
       or coalesce(p->>'account_type','') = '' then
      raise exception 'Fill all required fields';
    end if;
    if v_name ~* '^\s*(د\.?|دكتور|دكتورة|أ\.?\s?د\.?|dr\.?)(\s|$)' then
      raise exception 'Doctor name must not start with a title (Dr / د. / دكتور / أ.د)';
    end if;
    if not exists (select 1 from box_territory bt join territories t on t.id = bt.territory_id
                   where bt.box_id = v_box and t.name = v_terr and coalesce(bt.valid_to,'infinity') >= current_date)
       or not exists (select 1 from portal_geo g where g.line_id = v_line and g.territory_name = v_terr and g.brick_name = v_brick) then
      raise exception 'Territory / Brick is not valid for your box';
    end if;
    insert into portal_requests(kind, rep_id, line_id, box_id, account_type, doctor_name, account_name, address, phone,
                                territory, brick, speciality, class, notes)
    values ('add', v_rep, v_line, v_box, p->>'account_type', v_name, nullif(btrim(coalesce(p->>'account_name','')),''),
            btrim(p->>'address'), btrim(p->>'phone'), v_terr, v_brick, p->>'speciality', p->>'class',
            nullif(btrim(coalesce(p->>'notes','')),''))
    returning id into v_id;
  elsif v_kind in ('deactivate','edit') then
    if not exists (select 1 from portal_my_doctors('') x where x.doctor_id = (p->>'doctor_id')::int)
       and not exists (select 1 from list_snapshot s where s.doctor_id = (p->>'doctor_id')::int and s.rep_id = v_rep
                       and s.month = (select max(month) from list_snapshot)) then
      raise exception 'Doctor is not in your list';
    end if;
    if v_kind = 'deactivate' and btrim(coalesce(p->>'reason','')) = '' then raise exception 'Reason is required'; end if;
    if v_kind = 'edit' and (p->'changes') is null then raise exception 'Nothing to change'; end if;
    insert into portal_requests(kind, rep_id, line_id, box_id, doctor_id, changes, reason, notes)
    values (v_kind, v_rep, v_line, v_box, (p->>'doctor_id')::int, p->'changes', nullif(btrim(coalesce(p->>'reason','')),''),
            nullif(btrim(coalesce(p->>'notes','')),''))
    returning id into v_id;
  else
    raise exception 'Unknown request kind';
  end if;
  return v_id;
end $$;

-- request list for the caller: rep = own, dm = team, admin = all. Optional status filter.
create or replace function portal_requests_list(p_status text default null) returns table(
  id bigint, kind text, status text, rep_id int, rep_name text, rep_code text, line text, box text,
  account_type text, doctor_name text, account_name text, address text, phone text, territory text, brick text,
  speciality text, class text, notes text, doctor_id int, current_doctor text, changes jsonb, reason text,
  created_at timestamptz, decided_at timestamptz, decision_note text, done_at timestamptz)
language sql stable security definer set search_path = public as $$
  select q.id, q.kind, q.status, q.rep_id, r.name, r.code, l.name, b.name,
         q.account_type, q.doctor_name, q.account_name, q.address, q.phone, q.territory, q.brick,
         q.speciality, q.class, q.notes, q.doctor_id, d.doctor_name, q.changes, q.reason,
         q.created_at, q.decided_at, q.decision_note, q.done_at
  from portal_requests q
  join reps r on r.id = q.rep_id
  left join lines l on l.id = q.line_id
  left join boxes b on b.id = q.box_id
  left join doctors d on d.id = q.doctor_id
  where (p_status is null or q.status = p_status)
    and (is_admin()
         or q.rep_id = my_rep_id()
         or q.box_id in (select my_box_ids()))
  order by q.created_at desc limit 1000
$$;

create or replace function portal_decide(p_id bigint, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  update portal_requests q
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_at = now(), decision_note = nullif(btrim(coalesce(p_note,'')),''), manager_id = my_manager_id()
   where q.id = p_id and q.status = 'pending'
     and (is_admin() or q.box_id in (select my_box_ids()));
  if not found then raise exception 'Request not found or already decided'; end if;
end $$;

create or replace function portal_mark_done(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not is_admin() then raise exception 'admin only'; end if;
  update portal_requests set status = 'done', done_at = now() where id = any(p_ids) and status = 'approved';
  get diagnostics n = row_count; return n;
end $$;

-- CRM ids to put in the SFE export
create or replace function portal_export_rows(p_ids bigint[]) returns table(
  id bigint, kind text, line text, crm_line_id int, rep_code text, rep_name text, account_type text, crm_account_type_id int,
  doctor_name text, account_name text, address text, phone text, territory text, crm_territory_id int, brick text, crm_brick_id int,
  speciality text, crm_speciality_id int, class text, notes text, doctor_id int, account_id text, doctor_ext_id text, changes jsonb, reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return query
  select q.id, q.kind, l.name, (select crm_id from portal_ref where kind='line' and name = l.name), r.code, r.name,
         q.account_type, (select crm_id from portal_ref where kind='account_type' and name = regexp_replace(q.account_type,'s$','')),
         q.doctor_name, q.account_name, q.address, q.phone, q.territory,
         (select g.crm_territory_id from portal_geo g where g.line_id = q.line_id and g.territory_name = q.territory limit 1),
         q.brick,
         (select g.crm_brick_id from portal_geo g where g.line_id = q.line_id and g.territory_name = q.territory and g.brick_name = q.brick limit 1),
         q.speciality, (select crm_id from portal_ref where kind='speciality' and name = q.speciality),
         q.class, q.notes, q.doctor_id, d.account_id, d.doctor_ext_id, q.changes, q.reason
  from portal_requests q join reps r on r.id = q.rep_id left join lines l on l.id = q.line_id left join doctors d on d.id = q.doctor_id
  where q.id = any(p_ids) order by q.id;
end $$;

grant execute on function portal_me(), portal_lookups(), portal_my_doctors(text), portal_submit(jsonb),
  portal_requests_list(text), portal_decide(bigint, boolean, text), portal_mark_done(bigint[]), portal_export_rows(bigint[])
  to authenticated;
revoke execute on function portal_me(), portal_lookups(), portal_my_doctors(text), portal_submit(jsonb),
  portal_requests_list(text), portal_decide(bigint, boolean, text), portal_mark_done(bigint[]), portal_export_rows(bigint[]) from anon, public;
revoke all on portal_geo, portal_ref from anon;
select 'portal_core ok' as result;
