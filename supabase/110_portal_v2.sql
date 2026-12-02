-- Rep Portal v2: statuses, batches, status log, notifications, per-type field config, validation, duplicate check.
-- Idempotent. Replaces the v1 RPCs (portal_submit / portal_decide / portal_mark_done).

-- ---------- tables ----------
create table if not exists portal_batches (
  id bigint generated always as identity primary key,
  rep_id int not null references reps(id),
  month date not null,
  submitted_at timestamptz not null default now()
);
alter table portal_requests drop constraint if exists portal_requests_status_check;
update portal_requests set status = case status when 'pending' then 'under_manager' when 'approved' then 'under_sfe' when 'done' then 'completed' else status end;
alter table portal_requests add constraint portal_requests_status_check
  check (status in ('draft','under_manager','edit_requested','under_sfe','in_progress','completed','rejected','deleted'));
alter table portal_requests alter column status set default 'draft';
alter table portal_requests add column if not exists batch_id bigint references portal_batches(id);
alter table portal_requests add column if not exists department text;
alter table portal_requests add column if not exists sfe_note text;
alter table portal_requests add column if not exists updated_at timestamptz not null default now();
create index if not exists portal_requests_batch_ix on portal_requests (batch_id);

create table if not exists portal_status_log (
  id bigint generated always as identity primary key,
  request_id bigint not null references portal_requests(id),
  from_status text, to_status text not null,
  by_user uuid, by_name text, reason text,
  created_at timestamptz not null default now()
);
create index if not exists portal_status_log_req_ix on portal_status_log (request_id, created_at);

create table if not exists portal_notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null, request_id bigint references portal_requests(id),
  message text not null, is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists portal_notifications_user_ix on portal_notifications (user_id, is_read, created_at desc);

create table if not exists portal_account_type_fields (
  account_type text not null, field text not null,
  visible boolean not null default true, required boolean not null default false, label text,
  primary key (account_type, field)
);
create table if not exists portal_lookup (kind text not null, value text not null, sort int not null default 0, primary key (kind, value));
alter table portal_batches enable row level security;
alter table portal_status_log enable row level security;
alter table portal_notifications enable row level security;
alter table portal_account_type_fields enable row level security;
alter table portal_lookup enable row level security;

-- ---------- seed ----------
insert into portal_lookup(kind, value, sort) values
  ('class','A',1),('class','B',2),('class','C',3),
  ('deact_reason','Moved / left the area',1),('deact_reason','Stopped practice',2),('deact_reason','Duplicate',3),
  ('deact_reason','Not interested',4),('deact_reason','Other',5)
on conflict do nothing;

delete from portal_account_type_fields;
insert into portal_account_type_fields(account_type, field, visible, required, label)
select t.at, f.field, f.vis, f.req, f.label
from (values ('Clinics'),('Poly Clinics'),('Hospitals'),('AM Center'),('Pharmacy'),('Distributors')) t(at)
cross join (values
  ('doctor_name', true,  true,  'Doctor name'),
  ('account_name',false, false, 'Account name'),
  ('department', false, false, 'Department'),
  ('address',     true,  true,  'Address'),
  ('phone',       true,  true,  'Phone'),
  ('territory',   true,  true,  'Territory'),
  ('brick',       true,  true,  'Brick'),
  ('speciality',  true,  true,  'Speciality'),
  ('class',       true,  true,  'Class'),
  ('notes',       true,  false, 'Notes')) f(field, vis, req, label);
update portal_account_type_fields set visible = true, required = true,  label = 'Poly Clinic name' where account_type = 'Poly Clinics' and field = 'account_name';
update portal_account_type_fields set visible = true, required = true,  label = 'Hospital name'     where account_type = 'Hospitals'    and field = 'account_name';
update portal_account_type_fields set visible = true, required = true,  label = 'Department'        where account_type = 'Hospitals'    and field = 'department';
update portal_account_type_fields set visible = true, required = true,  label = 'Center name'       where account_type = 'AM Center'    and field = 'account_name';
update portal_account_type_fields set visible = true, required = true,  label = 'Pharmacy name'     where account_type = 'Pharmacy'     and field = 'account_name';
update portal_account_type_fields set label = 'Pharmacist / owner name'                             where account_type = 'Pharmacy'     and field = 'doctor_name';
update portal_account_type_fields set visible = false, required = false                             where account_type = 'Pharmacy'     and field = 'speciality';
update portal_account_type_fields set visible = true, required = true,  label = 'Distributor name'  where account_type = 'Distributors' and field = 'account_name';
update portal_account_type_fields set visible = false, required = false                             where account_type = 'Distributors' and field in ('doctor_name','speciality','class');

-- ---------- text helpers ----------
create or replace function portal_clean_name(p text) returns text
language plpgsql immutable as $$
declare s text := coalesce(p, '');
begin
  s := regexp_replace(s, '\s+', ' ', 'g');
  s := regexp_replace(s, '(^|\s)(د|أ\s?د|ا\s?د)\.(?=\S)', ' ', 'gi');
  s := regexp_replace(s, '(^|\s)(dr|prof)\.(?=\S)', ' ', 'gi');
  s := regexp_replace(s, '(^|\s)(د\.|دكتور|دكتورة|دكتوره|أ\.?\s?د\.?|ا\.?\s?د\.?|dr\.?|prof\.?|د)(?=\s|$)', ' ', 'gi');
  s := regexp_replace(s, '(^|\s)(د\.|دكتور|دكتورة|دكتوره|أ\.?\s?د\.?|ا\.?\s?د\.?|dr\.?|prof\.?|د)(?=\s|$)', ' ', 'gi');
  s := regexp_replace(s, '[^ء-يA-Za-z ]', '', 'g');
  return btrim(regexp_replace(s, '\s+', ' ', 'g'));
end $$;

create or replace function portal_norm(p text) returns text
language sql immutable as $$ select lower(translate(portal_clean_name(p), 'أإآىة', 'ااايه')) $$;

create or replace function portal_valid_name(p text, p_label text default 'Name') returns text
language plpgsql immutable as $$
declare c text := portal_clean_name(p);
begin
  if c = '' then raise exception '% is required', p_label; end if;
  if array_length(string_to_array(c, ' '), 1) < 2 then raise exception '% must have at least first and second name', p_label; end if;
  if c ~ '[ء-ي]' and c ~ '[A-Za-z]' then raise exception '% must be all Arabic or all English', p_label; end if;
  return c;
end $$;

create or replace function portal_valid_phone(p text) returns text
language plpgsql immutable as $$
declare d text := regexp_replace(translate(coalesce(p,''), '٠١٢٣٤٥٦٧٨٩', '0123456789'), '\D', '', 'g');
begin
  if d ~ '^01[0125][0-9]{8}$' or d ~ '^0[2-9][0-9]{7,9}$' then return d; end if;
  raise exception 'Phone must be an Egyptian mobile (11 digits, 010/011/012/015) or a landline with area code';
end $$;

-- ---------- helpers ----------
create or replace function portal_box_manager(p_box int) returns int
language sql stable security definer set search_path = public as $$
  select manager_id from manager_box where box_id = p_box and coalesce(valid_to,'infinity') >= current_date order by valid_from desc limit 1
$$;

create or replace function portal_user_of(p_rep int, p_mgr int) returns uuid
language sql stable security definer set search_path = public as $$
  select user_id from user_roles where (p_rep is not null and rep_id = p_rep) or (p_mgr is not null and manager_id = p_mgr) limit 1
$$;

create or replace function portal_actor_name() returns text
language sql stable security definer set search_path = public as $$
  select case when is_admin() then 'SFE Team'
              when my_manager_id() is not null then (select name from managers where id = my_manager_id())
              else (select name from reps where id = my_rep_id()) end
$$;

create or replace function portal_log(p_id bigint, p_from text, p_to text, p_reason text) returns void
language sql security definer set search_path = public as $$
  insert into portal_status_log(request_id, from_status, to_status, by_user, by_name, reason)
  values (p_id, p_from, p_to, auth.uid(), portal_actor_name(), p_reason)
$$;

create or replace function portal_notify(p_user uuid, p_id bigint, p_msg text) returns void
language sql security definer set search_path = public as $$
  insert into portal_notifications(user_id, request_id, message) select p_user, p_id, p_msg where p_user is not null
$$;

create or replace function portal_item_label(p_id bigint) returns text
language sql stable security definer set search_path = public as $$
  select case q.kind when 'add' then 'New: ' || coalesce(nullif(q.doctor_name,''), q.account_name)
                     when 'deactivate' then 'Deactivate: ' || coalesce(d.doctor_name, '?')
                     else 'Edit: ' || coalesce(d.doctor_name, '?') end
  from portal_requests q left join doctors d on d.id = q.doctor_id where q.id = p_id
$$;

-- ---------- lookups / me ----------
drop function if exists portal_lookups();
create or replace function portal_lookups() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'specialities', (select jsonb_agg(name order by name) from portal_ref where kind='speciality'),
    'account_types', jsonb_build_array('Clinics','Poly Clinics','Hospitals','AM Center','Pharmacy','Distributors'),
    'classes', (select jsonb_agg(value order by sort) from portal_lookup where kind='class'),
    'deact_reasons', (select jsonb_agg(value order by sort) from portal_lookup where kind='deact_reason'),
    'fields', (select jsonb_agg(jsonb_build_object('account_type', account_type, 'field', field, 'visible', visible, 'required', required, 'label', label)) from portal_account_type_fields))
$$;

-- ---------- duplicate check (warn, never block) ----------
create or replace function portal_dup_check(p_name text, p_brick text default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare n text := portal_norm(p_name); r jsonb;
begin
  if n = '' then return '[]'::jsonb; end if;
  select coalesce(jsonb_agg(x), '[]'::jsonb) into r from (
    select jsonb_build_object('source','target list','name',d.doctor_name,'detail',concat_ws(' · ', d.account_name, b.name)) x
    from list_snapshot s join doctors d on d.id = s.doctor_id left join bricks b on b.id = s.brick_id
    where s.month = (select max(month) from list_snapshot) and d.name_norm = portal_norm(d.doctor_name) and portal_norm(d.doctor_name) = n
      and (p_brick is null or b.name = p_brick)
    limit 5
  ) a;
  r := r || coalesce((select jsonb_agg(jsonb_build_object('source','pending request','name',q.doctor_name,'detail',concat_ws(' · ', q.brick, q.status)))
         from portal_requests q where q.kind='add' and q.status not in ('rejected','deleted') and portal_norm(q.doctor_name) = n
           and (p_brick is null or q.brick = p_brick)), '[]'::jsonb);
  return r;
end $$;

-- ---------- rep: save item (draft) ----------
drop function if exists portal_submit(jsonb);
create or replace function portal_save_item(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_rep int := my_rep_id(); v_box int; v_line smallint; v_kind text := p->>'kind'; v_id bigint := nullif(p->>'id','')::bigint;
  v_at text := p->>'account_type'; v_name text; v_acc text; v_dept text; v_addr text; v_phone text;
  v_terr text := btrim(coalesce(p->>'territory','')); v_brick text := btrim(coalesce(p->>'brick',''));
  v_spec text := nullif(btrim(coalesce(p->>'speciality','')),''); v_class text := nullif(btrim(coalesce(p->>'class','')),'');
  v_doc int := nullif(p->>'doctor_id','')::int; v_ch jsonb := '{}'::jsonb; f record; old_row record; k text; v_new text;
  v_cur text;
begin
  if v_rep is null then raise exception 'reps only'; end if;
  v_box := portal_rep_box(v_rep);
  select line_id into v_line from boxes where id = v_box;
  if v_id is not null then
    select status into v_cur from portal_requests where id = v_id and rep_id = v_rep;
    if v_cur is null then raise exception 'Item not found'; end if;
    if v_cur not in ('draft','edit_requested') then raise exception 'This item can no longer be edited'; end if;
  end if;

  if v_kind = 'add' then
    if not exists (select 1 from portal_account_type_fields where account_type = v_at) then raise exception 'Choose an account type'; end if;
    for f in select * from portal_account_type_fields where account_type = v_at and visible and required loop
      if btrim(coalesce(p->>f.field,'')) = '' then raise exception '% is required', coalesce(f.label, f.field); end if;
    end loop;
    if exists (select 1 from portal_account_type_fields where account_type = v_at and field = 'doctor_name' and visible) then
      v_name := portal_valid_name(p->>'doctor_name', 'Doctor name');
    end if;
    v_acc := nullif(btrim(coalesce(p->>'account_name','')),'');
    v_dept := nullif(btrim(coalesce(p->>'department','')),'');
    v_phone := portal_valid_phone(p->>'phone');
    v_addr := btrim(coalesce(p->>'address',''));
    if char_length(v_addr) < 10 then raise exception 'Address must be at least 10 characters'; end if;
    if not exists (select 1 from box_territory bt join territories t on t.id = bt.territory_id
                   where bt.box_id = v_box and t.name = v_terr and coalesce(bt.valid_to,'infinity') >= current_date)
       or not exists (select 1 from portal_geo g where g.line_id = v_line and g.territory_name = v_terr and g.brick_name = v_brick) then
      raise exception 'Territory / Brick is not valid for your box';
    end if;
    if v_at = 'Pharmacy' then v_spec := 'Pharmacy'; end if;
    if v_id is null then
      insert into portal_requests(kind, status, rep_id, line_id, box_id, account_type, doctor_name, account_name, department, address, phone,
                                  territory, brick, speciality, class, notes)
      values ('add','draft', v_rep, v_line, v_box, v_at, v_name, v_acc, v_dept, v_addr, v_phone, v_terr, v_brick, v_spec, v_class,
              nullif(btrim(coalesce(p->>'notes','')),''))
      returning id into v_id;
      perform portal_log(v_id, null, 'draft', null);
    else
      update portal_requests set account_type = v_at, doctor_name = v_name, account_name = v_acc, department = v_dept, address = v_addr,
        phone = v_phone, territory = v_terr, brick = v_brick, speciality = v_spec, class = v_class,
        notes = nullif(btrim(coalesce(p->>'notes','')),''), updated_at = clock_timestamp() where id = v_id;
    end if;
  elsif v_kind = 'deactivate' then
    if not exists (select 1 from list_snapshot s where s.doctor_id = v_doc and s.rep_id = v_rep and s.month = (select max(month) from list_snapshot)) then
      raise exception 'Doctor is not in your list';
    end if;
    if btrim(coalesce(p->>'reason','')) = '' then raise exception 'Reason is required'; end if;
    if p->>'reason' = 'Other' and btrim(coalesce(p->>'reason_text','')) = '' then raise exception 'Write the reason'; end if;
    v_cur := case when p->>'reason' = 'Other' then 'Other: ' || btrim(p->>'reason_text') else p->>'reason' end;
    if v_id is null then
      insert into portal_requests(kind, status, rep_id, line_id, box_id, doctor_id, reason, notes)
      values ('deactivate','draft', v_rep, v_line, v_box, v_doc, v_cur, nullif(btrim(coalesce(p->>'notes','')),'')) returning id into v_id;
      perform portal_log(v_id, null, 'draft', null);
    else
      update portal_requests set doctor_id = v_doc, reason = v_cur, notes = nullif(btrim(coalesce(p->>'notes','')),''), updated_at = clock_timestamp() where id = v_id;
    end if;
  elsif v_kind = 'edit' then
    if not exists (select 1 from list_snapshot s where s.doctor_id = v_doc and s.rep_id = v_rep and s.month = (select max(month) from list_snapshot)) then
      raise exception 'Doctor is not in your list';
    end if;
    select d.doctor_name, sp.name as speciality, s.class, b.name as brick into old_row
      from doctors d left join specialities sp on sp.id = d.speciality_id
      left join list_snapshot s on s.doctor_id = d.id and s.month = (select max(month) from list_snapshot)
      left join bricks b on b.id = s.brick_id where d.id = v_doc;
    for k in select jsonb_object_keys(coalesce(p->'changes','{}'::jsonb)) loop
      v_new := btrim(p->'changes'->>k);
      if v_new = '' then continue; end if;
      if k = 'doctor_name' then v_new := portal_valid_name(v_new, 'Doctor name');
        v_ch := v_ch || jsonb_build_object(k, jsonb_build_object('old', old_row.doctor_name, 'new', v_new));
      elsif k = 'phone' then v_ch := v_ch || jsonb_build_object(k, jsonb_build_object('old', null, 'new', portal_valid_phone(v_new)));
      elsif k = 'address' then
        if char_length(v_new) < 10 then raise exception 'Address must be at least 10 characters'; end if;
        v_ch := v_ch || jsonb_build_object(k, jsonb_build_object('old', null, 'new', v_new));
      elsif k = 'speciality' then v_ch := v_ch || jsonb_build_object(k, jsonb_build_object('old', old_row.speciality, 'new', v_new));
      elsif k = 'class' then v_ch := v_ch || jsonb_build_object(k, jsonb_build_object('old', old_row.class, 'new', v_new));
      elsif k = 'territory' then v_ch := v_ch || jsonb_build_object(k, jsonb_build_object('old', null, 'new', v_new));
      elsif k = 'brick' then v_ch := v_ch || jsonb_build_object(k, jsonb_build_object('old', old_row.brick, 'new', v_new));
      end if;
    end loop;
    if v_ch = '{}'::jsonb then raise exception 'Change at least one field'; end if;
    if v_ch ? 'brick' then
      if not exists (select 1 from portal_geo g join box_territory bt on true join territories t on t.id = bt.territory_id and t.name = g.territory_name
                     where g.line_id = v_line and bt.box_id = v_box and coalesce(bt.valid_to,'infinity') >= current_date
                       and g.brick_name = v_ch->'brick'->>'new'
                       and (not (v_ch ? 'territory') or g.territory_name = v_ch->'territory'->>'new')) then
        raise exception 'Brick is not valid for your box';
      end if;
    end if;
    if v_id is null then
      insert into portal_requests(kind, status, rep_id, line_id, box_id, doctor_id, changes, notes)
      values ('edit','draft', v_rep, v_line, v_box, v_doc, v_ch, nullif(btrim(coalesce(p->>'notes','')),'')) returning id into v_id;
      perform portal_log(v_id, null, 'draft', null);
    else
      update portal_requests set doctor_id = v_doc, changes = v_ch, notes = nullif(btrim(coalesce(p->>'notes','')),''), updated_at = clock_timestamp() where id = v_id;
    end if;
  else
    raise exception 'Unknown request kind';
  end if;
  return v_id;
end $$;

create or replace function portal_delete_item(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare s text;
begin
  select status into s from portal_requests where id = p_id and rep_id = my_rep_id();
  if s is null then raise exception 'Item not found'; end if;
  if s not in ('draft','edit_requested') then raise exception 'This item can no longer be deleted'; end if;
  update portal_requests set status = 'deleted', updated_at = now() where id = p_id;
  perform portal_log(p_id, s, 'deleted', null);
end $$;

-- send every draft (and every "edit requested" item the rep has edited since) to the manager / SFE
create or replace function portal_submit_batch() returns int
language plpgsql security definer set search_path = public as $$
declare v_rep int := my_rep_id(); v_box int := portal_rep_box(my_rep_id()); v_mgr int; v_b bigint; r record; n int := 0; v_to text;
begin
  if v_rep is null then raise exception 'reps only'; end if;
  v_mgr := portal_box_manager(v_box);
  v_to := case when v_mgr is null then 'under_sfe' else 'under_manager' end;
  insert into portal_batches(rep_id, month) values (v_rep, date_trunc('month', now())::date) returning id into v_b;
  for r in select id, status from portal_requests where rep_id = v_rep
             and (status = 'draft' or (status = 'edit_requested' and updated_at > coalesce(decided_at, '-infinity'))) loop
    update portal_requests set status = v_to, batch_id = v_b, updated_at = now(), decided_at = null where id = r.id;
    perform portal_log(r.id, r.status, v_to, case when v_mgr is null then 'No manager on this box: sent straight to SFE' end);
    n := n + 1;
  end loop;
  if n = 0 then delete from portal_batches where id = v_b; raise exception 'Nothing to submit'; end if;
  perform portal_notify(portal_user_of(null, v_mgr), null, format('%s sent %s item(s) for your review', portal_actor_name(), n));
  return n;
end $$;

-- ---------- lists ----------
drop function if exists portal_requests_list(text);
create or replace function portal_requests_list(p_status text default null) returns table(
  id bigint, batch_id bigint, kind text, status text, rep_id int, rep_name text, rep_code text, line text, box text,
  account_type text, doctor_name text, account_name text, department text, address text, phone text, territory text, brick text,
  speciality text, class text, notes text, doctor_id int, current_doctor text, changes jsonb, reason text,
  created_at timestamptz, updated_at timestamptz, decided_at timestamptz, decision_note text, sfe_note text, done_at timestamptz, month date)
language sql stable security definer set search_path = public as $$
  select q.id, q.batch_id, q.kind, q.status, q.rep_id, r.name, r.code, l.name, b.name,
         q.account_type, q.doctor_name, q.account_name, q.department, q.address, q.phone, q.territory, q.brick,
         q.speciality, q.class, q.notes, q.doctor_id, d.doctor_name, q.changes, q.reason,
         q.created_at, q.updated_at, q.decided_at, q.decision_note, q.sfe_note, q.done_at, bt.month
  from portal_requests q
  join reps r on r.id = q.rep_id
  left join lines l on l.id = q.line_id
  left join boxes b on b.id = q.box_id
  left join doctors d on d.id = q.doctor_id
  left join portal_batches bt on bt.id = q.batch_id
  where q.status <> 'deleted' and (p_status is null or q.status = p_status)
    and (q.rep_id = my_rep_id()
         or (q.status <> 'draft' and (is_admin() or q.box_id in (select my_box_ids()))))
  order by q.created_at desc limit 2000
$$;

create or replace function portal_status_history(p_id bigint) returns table(created_at timestamptz, from_status text, to_status text, by_name text, reason text)
language sql stable security definer set search_path = public as $$
  select l.created_at, l.from_status, l.to_status, l.by_name, l.reason from portal_status_log l
  where l.request_id = p_id and exists (select 1 from portal_requests q where q.id = p_id and
      (q.rep_id = my_rep_id() or is_admin() or q.box_id in (select my_box_ids())))
  order by l.created_at
$$;

-- ---------- manager ----------
drop function if exists portal_decide(bigint, boolean, text);
create or replace function portal_manager_decide(p_id bigint, p_action text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare q record; v_to text;
begin
  select * into q from portal_requests where id = p_id and status = 'under_manager' and box_id in (select my_box_ids());
  if not found then raise exception 'Item not found or already decided'; end if;
  if p_action = 'approve' then v_to := 'under_sfe';
  elsif p_action = 'reject' then v_to := 'rejected';
  elsif p_action = 'edit' then v_to := 'edit_requested';
  else raise exception 'Unknown action'; end if;
  if v_to <> 'under_sfe' and btrim(coalesce(p_reason,'')) = '' then raise exception 'Reason is required'; end if;
  update portal_requests set status = v_to, decided_at = now(), decision_note = nullif(btrim(coalesce(p_reason,'')),''),
         manager_id = my_manager_id(), updated_at = now() where id = p_id;
  perform portal_log(p_id, 'under_manager', v_to, p_reason);
  perform portal_notify(portal_user_of(q.rep_id, null), p_id,
    format('%s: %s', portal_item_label(p_id), case v_to when 'under_sfe' then 'approved by your manager' when 'rejected' then 'rejected by your manager' else 'your manager asked for changes' end));
end $$;

create or replace function portal_manager_approve_rep(p_rep int) returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0;
begin
  for r in select id from portal_requests where rep_id = p_rep and status = 'under_manager' and box_id in (select my_box_ids()) loop
    perform portal_manager_decide(r.id, 'approve', null); n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- SFE ----------
drop function if exists portal_mark_done(bigint[]);
create or replace function portal_sfe_decide(p_ids bigint[], p_action text, p_reason text default null) returns int
language plpgsql security definer set search_path = public as $$
declare q record; v_to text; n int := 0;
begin
  if not is_admin() then raise exception 'SFE only'; end if;
  if p_action = 'progress' then v_to := 'in_progress';
  elsif p_action = 'complete' then v_to := 'completed';
  elsif p_action = 'reject' then v_to := 'rejected';
  else raise exception 'Unknown action'; end if;
  if v_to = 'rejected' and btrim(coalesce(p_reason,'')) = '' then raise exception 'Reason is required'; end if;
  for q in select * from portal_requests where id = any(p_ids) and status in ('under_sfe','in_progress') loop
    if v_to = 'in_progress' and q.status = 'in_progress' then continue; end if;
    update portal_requests set status = v_to, sfe_note = nullif(btrim(coalesce(p_reason,'')),''), updated_at = now(),
           done_at = case when v_to = 'completed' then now() else done_at end where id = q.id;
    perform portal_log(q.id, q.status, v_to, p_reason);
    if v_to in ('completed','rejected') then
      perform portal_notify(portal_user_of(q.rep_id, null), q.id, format('%s: %s by SFE Team', portal_item_label(q.id), case v_to when 'completed' then 'completed' else 'rejected' end));
      perform portal_notify(portal_user_of(null, portal_box_manager(q.box_id)), q.id, format('%s (%s): %s by SFE Team', portal_item_label(q.id), (select name from reps where id = q.rep_id), case v_to when 'completed' then 'completed' else 'rejected' end));
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- export (SFE): any approved item
drop function if exists portal_export_rows(bigint[]);
create or replace function portal_export_rows(p_ids bigint[]) returns table(
  id bigint, kind text, line text, crm_line_id int, rep_code text, rep_name text, account_type text, crm_account_type_id int,
  doctor_name text, account_name text, department text, address text, phone text, territory text, crm_territory_id int, brick text, crm_brick_id int,
  speciality text, crm_speciality_id int, class text, crm_class_id int, notes text, doctor_id int, account_id text, doctor_ext_id text, current_doctor text,
  current_account text, current_account_type text, crm_current_acc_type_id int, changes jsonb, reason text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'admin only'; end if;
  return query
  select q.id, q.kind, l.name, (select pr.crm_id from portal_ref pr where pr.kind='line' and pr.name = l.name), r.code, r.name,
         q.account_type, (select pr.crm_id from portal_ref pr where pr.kind='account_type' and pr.name = regexp_replace(q.account_type,'s$','')),
         q.doctor_name, q.account_name, q.department, q.address, q.phone, q.territory,
         (select g.crm_territory_id from portal_geo g where g.line_id = q.line_id and g.territory_name = q.territory limit 1),
         q.brick,
         (select g.crm_brick_id from portal_geo g where g.line_id = q.line_id and g.territory_name = q.territory and g.brick_name = q.brick limit 1),
         q.speciality, (select pr.crm_id from portal_ref pr where pr.kind='speciality' and pr.name = q.speciality),
         q.class, (select pr.crm_id from portal_ref pr where pr.kind='class' and pr.name = q.class), q.notes, q.doctor_id, d.account_id, d.doctor_ext_id, d.doctor_name,
         d.account_name, dat.name, (select pr.crm_id from portal_ref pr where pr.kind='account_type' and pr.name = regexp_replace(dat.name,'s$','')), q.changes, q.reason
  from portal_requests q join reps r on r.id = q.rep_id left join lines l on l.id = q.line_id left join doctors d on d.id = q.doctor_id left join account_types dat on dat.id = d.account_type_id
  where q.id = any(p_ids) order by q.id;
end $$;

-- ---------- notifications ----------
create or replace function portal_notifications_list() returns table(id bigint, request_id bigint, message text, is_read boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select n.id, n.request_id, n.message, n.is_read, n.created_at from portal_notifications n where n.user_id = auth.uid() order by n.created_at desc limit 50
$$;
create or replace function portal_notifications_read() returns void
language sql security definer set search_path = public as $$
  update portal_notifications set is_read = true where user_id = auth.uid() and not is_read
$$;

-- ---------- me: add manager ----------
create or replace function portal_me() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_rep int := my_rep_id(); v_mgr int := my_manager_id(); r jsonb;
begin
  if is_admin() then
    return jsonb_build_object('role','admin','name','SFE Team');
  elsif v_mgr is not null then
    select jsonb_build_object('role','dm','manager_id',m.id,'name',m.name,'code',m.code) into r from managers m where m.id = v_mgr;
    return r;
  elsif v_rep is not null then
    select jsonb_build_object('role','rep','rep_id',rp.id,'name',rp.name,'code',rp.code,
      'box_id', b.id, 'box', b.name, 'line_id', b.line_id, 'line', l.name,
      'manager', (select name from managers where id = portal_box_manager(b.id)),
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

grant execute on function portal_lookups(), portal_dup_check(text,text), portal_save_item(jsonb), portal_delete_item(bigint), portal_submit_batch(),
  portal_requests_list(text), portal_status_history(bigint), portal_manager_decide(bigint,text,text), portal_manager_approve_rep(int),
  portal_sfe_decide(bigint[],text,text), portal_export_rows(bigint[]), portal_notifications_list(), portal_notifications_read(), portal_me() to authenticated;
revoke execute on function portal_lookups(), portal_dup_check(text,text), portal_save_item(jsonb), portal_delete_item(bigint), portal_submit_batch(),
  portal_requests_list(text), portal_status_history(bigint), portal_manager_decide(bigint,text,text), portal_manager_approve_rep(int),
  portal_sfe_decide(bigint[],text,text), portal_export_rows(bigint[]), portal_notifications_list(), portal_notifications_read(), portal_me() from anon, public;
select 'portal v2 ok' as result;
