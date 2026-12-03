-- Rola Faried (National Sales Manager CIRA 3) takes code 1C0783 (position code, was Hussein Habib - Resigned)
-- and covers the vacant CIRA 3 boxes 75-80.
update managers set code = null where id = 31 and code = '1C0783';
update managers set code = '1C0783' where id = 34;
insert into manager_box (manager_id, box_id, valid_from)
select 34, b.id, date '2026-01-01' from boxes b
where b.id between 75 and 80
  and not exists (select 1 from manager_box mb where mb.box_id = b.id and coalesce(mb.valid_to,'infinity') >= current_date);
-- Portal logins: one account per ACTIVE rep / manager. Username = code, initial PIN 1234.
-- Supabase needs >= 6 chars, so the app sends 'cira-' + PIN. Safe to re-run (only creates missing accounts).
do $$
declare r record; v_id uuid; v_email text; v_pw text;
begin
  v_pw := extensions.crypt('cira-1234', extensions.gen_salt('bf'));
  for r in
    select 'rep' as role, id, code from reps where status = 'Active' and code is not null
    union all
    select 'dm', id, code from managers where status = 'Active' and code is not null
  loop
    if exists (select 1 from user_roles ur where (r.role = 'rep' and ur.rep_id = r.id) or (r.role = 'dm' and ur.manager_id = r.id)) then
      continue;
    end if;
    v_email := (case when r.role = 'rep' then 'rep-' else 'dm-' end) || lower(regexp_replace(r.code, '[^A-Za-z0-9]', '', 'g')) || '@portal.cira.app';
    v_id := gen_random_uuid();
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change, email_change_token_new, email_change_token_current, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email, v_pw, now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '');
    insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', false), 'email', v_id::text, now(), now(), now());
    insert into user_roles (user_id, role, rep_id, manager_id)
    values (v_id, r.role, case when r.role = 'rep' then r.id end, case when r.role = 'dm' then r.id end);
  end loop;
end $$;

select role, count(*) accounts from user_roles group by 1 order by 1;
select 'reps without code' k, count(*) from reps where status='Active' and code is null
union all select 'managers without code', count(*) from managers where status='Active' and code is null
union all select 'active reps without box', count(*) from reps r where status='Active' and portal_rep_box(r.id) is null;
select m.name, m.code, (select count(*) from manager_box mb where mb.manager_id=m.id and coalesce(mb.valid_to,'infinity')>=current_date) boxes,
 (select count(*) from user_roles ur where ur.manager_id=m.id) account from managers m where m.id in (31,34);
