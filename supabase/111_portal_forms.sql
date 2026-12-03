-- Portal forms v3: Poly Clinics / AM Center / Hospitals account naming, optional phone + class, Arabic clinic names.
-- Run after 110. Idempotent.
alter table portal_requests add column if not exists acct_prefix text;
alter table portal_requests add column if not exists acct_base text;
alter table portal_requests add column if not exists entry_mode text;

create table if not exists portal_speciality_ar (name text primary key, ar text not null);
alter table portal_speciality_ar enable row level security;
insert into portal_speciality_ar(name, ar) values
  ('Gyn','النساء'),('GP','عامة'),('Derma','جلدية'),('IM','الباطنة'),('Surgery','الجراحة'),('URO','مسالك بولية'),
  ('OPHTH','عيون'),('Andorology','ذكورة'),('RH','روماتيزم'),('Ortho','عظام'),('Pedia','أطفال'),
  ('Physio therapy','علاج طبيعي'),('PLASTIC SURGERY','جراحة تجميل'),('vascular','أوعية دموية'),
  ('Dentist','أسنان'),('Neurology','مخ وأعصاب'),('Nutrition','تغذية')
on conflict (name) do update set ar = excluded.ar;

-- phone and class are optional everywhere
update portal_account_type_fields set required = false where field in ('phone','class');
-- Poly Clinics / AM Center / Hospitals are built by dedicated forms
update portal_account_type_fields set visible = false, required = false where account_type in ('Poly Clinics','AM Center','Hospitals') and field in ('speciality','class');

drop function if exists portal_lookups();
create or replace function portal_lookups() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'specialities', (select jsonb_agg(name order by name) from portal_ref where kind='speciality'),
    'clinic_specialities', (select jsonb_agg(jsonb_build_object('name', name, 'ar', ar) order by ar) from portal_speciality_ar),
    'account_types', jsonb_build_array('Clinics','Poly Clinics','Hospitals','AM Center','Pharmacy','Distributors'),
    'classes', (select jsonb_agg(value order by sort) from portal_lookup where kind='class'),
    'deact_reasons', (select jsonb_agg(value order by sort) from portal_lookup where kind='deact_reason'),
    'fields', (select jsonb_agg(jsonb_build_object('account_type', account_type, 'field', field, 'visible', visible, 'required', required, 'label', label)) from portal_account_type_fields))
$$;

drop function if exists portal_requests_list(text);
create or replace function portal_requests_list(p_status text default null) returns table(
  id bigint, batch_id bigint, kind text, status text, rep_id int, rep_name text, rep_code text, line text, box text,
  account_type text, doctor_name text, account_name text, department text, address text, phone text, territory text, brick text,
  speciality text, class text, notes text, doctor_id int, current_doctor text, changes jsonb, reason text,
  created_at timestamptz, updated_at timestamptz, decided_at timestamptz, decision_note text, sfe_note text, done_at timestamptz, month date,
  acct_prefix text, acct_base text, entry_mode text)
language sql stable security definer set search_path = public as $$
  select q.id, q.batch_id, q.kind, q.status, q.rep_id, r.name, r.code, l.name, b.name,
         q.account_type, q.doctor_name, q.account_name, q.department, q.address, q.phone, q.territory, q.brick,
         q.speciality, q.class, q.notes, q.doctor_id, d.doctor_name, q.changes, q.reason,
         q.created_at, q.updated_at, q.decided_at, q.decision_note, q.sfe_note, q.done_at, bt.month,
         q.acct_prefix, q.acct_base, q.entry_mode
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

create or replace function portal_save_item(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_rep int := my_rep_id(); v_box int; v_line smallint; v_kind text := p->>'kind'; v_id bigint := nullif(p->>'id','')::bigint;
  v_at text := p->>'account_type'; v_name text; v_acc text; v_dept text; v_addr text; v_phone text;
  v_terr text := btrim(coalesce(p->>'territory','')); v_brick text := btrim(coalesce(p->>'brick',''));
  v_spec text := nullif(btrim(coalesce(p->>'speciality','')),''); v_class text := nullif(btrim(coalesce(p->>'class','')),'');
  v_doc int := nullif(p->>'doctor_id','')::int; v_ch jsonb := '{}'::jsonb; f record; old_row record; k text; v_new text;
  v_cur text; v_pref text; v_base text; v_mode text; v_ar text;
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
    if v_at is null or v_at not in ('Clinics','Poly Clinics','Hospitals','AM Center','Pharmacy','Distributors') then raise exception 'Choose an account type'; end if;
    v_addr := btrim(coalesce(p->>'address',''));
    if char_length(v_addr) < 10 then raise exception 'Address must be at least 10 characters'; end if;
    v_phone := case when btrim(coalesce(p->>'phone','')) = '' then null else portal_valid_phone(p->>'phone') end;
    if not exists (select 1 from box_territory bt join territories t on t.id = bt.territory_id
                   where bt.box_id = v_box and t.name = v_terr and coalesce(bt.valid_to,'infinity') >= current_date)
       or not exists (select 1 from portal_geo g where g.line_id = v_line and g.territory_name = v_terr and g.brick_name = v_brick) then
      raise exception 'Territory / Brick is not valid for your box';
    end if;

    if v_at in ('Poly Clinics','AM Center','Hospitals') then
      v_base := btrim(regexp_replace(coalesce(p->>'acct_base',''), '\s+', ' ', 'g'));
      if v_base = '' then raise exception 'Account name is required'; end if;
      v_pref := case v_at when 'Hospitals' then 'مستشفى' else btrim(coalesce(p->>'acct_prefix','')) end;
      if v_at = 'Poly Clinics' and v_pref not in ('مركز','مستشفى','مستوصف') then raise exception 'Choose مركز / مستشفى / مستوصف'; end if;
      if v_at = 'AM Center' and v_pref not in ('تعاقد','مركز') then raise exception 'Choose تعاقد / مركز'; end if;
      v_mode := case when v_at = 'Poly Clinics' then 'name' else coalesce(nullif(p->>'entry_mode',''),'name') end;
      v_acc := v_pref || ' ' || v_base;
      if v_mode = 'name' then
        v_name := portal_valid_name(p->>'doctor_name', 'Doctor name');
        v_spec := null;
      else
        select ar into v_ar from portal_speciality_ar where name = v_spec;
        if v_ar is null then raise exception 'Choose the clinic speciality'; end if;
        v_acc := 'عيادة ' || v_ar || ' ' || v_acc;
        v_name := v_acc;
      end if;
      v_class := nullif(btrim(coalesce(p->>'class','')),'');
    else
      for f in select * from portal_account_type_fields where account_type = v_at and visible and required loop
        if btrim(coalesce(p->>f.field,'')) = '' then raise exception '% is required', coalesce(f.label, f.field); end if;
      end loop;
      if exists (select 1 from portal_account_type_fields where account_type = v_at and field = 'doctor_name' and visible) then
        v_name := portal_valid_name(p->>'doctor_name', 'Doctor name');
      end if;
      v_acc := nullif(btrim(coalesce(p->>'account_name','')),'');
      if v_at = 'Pharmacy' then v_spec := 'Pharmacy'; end if;
      v_pref := null; v_base := null; v_mode := null;
    end if;

    if v_id is null then
      insert into portal_requests(kind, status, rep_id, line_id, box_id, account_type, doctor_name, account_name, address, phone,
                                  territory, brick, speciality, class, notes, acct_prefix, acct_base, entry_mode)
      values ('add','draft', v_rep, v_line, v_box, v_at, v_name, v_acc, v_addr, v_phone, v_terr, v_brick, v_spec, v_class,
              nullif(btrim(coalesce(p->>'notes','')),''), v_pref, v_base, v_mode)
      returning id into v_id;
      perform portal_log(v_id, null, 'draft', null);
    else
      update portal_requests set account_type = v_at, doctor_name = v_name, account_name = v_acc, address = v_addr,
        phone = v_phone, territory = v_terr, brick = v_brick, speciality = v_spec, class = v_class,
        notes = nullif(btrim(coalesce(p->>'notes','')),''), acct_prefix = v_pref, acct_base = v_base, entry_mode = v_mode,
        updated_at = clock_timestamp() where id = v_id;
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

grant execute on function portal_lookups(), portal_requests_list(text), portal_save_item(jsonb) to authenticated;
revoke execute on function portal_lookups(), portal_requests_list(text), portal_save_item(jsonb) from anon, public;
select 'portal forms ok' as result;
