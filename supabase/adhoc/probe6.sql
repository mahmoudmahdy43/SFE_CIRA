\pset format unaligned
\pset tuples_only on
select 'clean1='||portal_clean_name('د. أحمد  محمد 12');
select 'clean2='||portal_clean_name('دكتور محمد علي');
select 'clean3='||portal_clean_name('Dr. Ahmed   Ali');
select 'clean4='||portal_clean_name('أ.د سامي حسن');
select 'clean5='||portal_clean_name('د.منى سعد');
select 'norm='||portal_norm('أحمد مصطفى هدى');
select 'phone='||portal_valid_phone('٠١٠١٢٣٤٥٦٧٨');
begin;
create temp table ctx as
with pick as (
  select ur.user_id rep_u, ur.rep_id, portal_box_manager(portal_rep_box(ur.rep_id)) mgr_id
  from user_roles ur where ur.role='rep' and portal_rep_box(ur.rep_id) is not null
    and exists (select 1 from user_roles m where m.manager_id = portal_box_manager(portal_rep_box(ur.rep_id)))
  order by ur.rep_id limit 1)
select rep_u, (select user_id from user_roles where manager_id = pick.mgr_id) mgr_u, (select user_id from user_roles where role='admin' limit 1) adm_u from pick;
grant select on ctx to authenticated;
select 'mgr_user_found='||(mgr_u is not null) from ctx;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub',(select rep_u from ctx),'role','authenticated')::text, true);
select 'id1='||portal_save_item(jsonb_build_object('kind','add','account_type','Clinics','doctor_name','د. سامي محمود','address','12 El Nasr street Cairo','phone','01012345678','territory',(portal_me()->'territories'->0->>'name'),'brick',(portal_me()->'territories'->0->'bricks'->>0),'speciality','Derma','class','B'));
select 'dup='||jsonb_array_length(portal_dup_check('سامي محمود', null));
select 'submit='||portal_submit_batch();
select 'rep_status='||string_agg(status,',') from portal_requests_list(null);
select set_config('request.jwt.claims', json_build_object('sub',(select mgr_u from ctx),'role','authenticated')::text, true);
select 'mgr_sees='||count(*) from portal_requests_list(null);
select portal_manager_decide((select id from portal_requests_list('under_manager') limit 1),'edit','fix address');
select set_config('request.jwt.claims', json_build_object('sub',(select rep_u from ctx),'role','authenticated')::text, true);
select 'rep_status2='||string_agg(status,',') from portal_requests_list(null);
select 'resubmit_without_edit='||(select count(*) from portal_requests where status='edit_requested' and updated_at > coalesce(decided_at,'-infinity'));
select 'id1b='||portal_save_item(jsonb_build_object('id',(select id from portal_requests_list('edit_requested') limit 1),'kind','add','account_type','Clinics','doctor_name','سامي محمود','address','12 El Nasr street, Nasr City, Cairo','phone','01012345678','territory',(portal_me()->'territories'->0->>'name'),'brick',(portal_me()->'territories'->0->'bricks'->>0),'speciality','Derma','class','B'));
select 'submit2='||portal_submit_batch();
select set_config('request.jwt.claims', json_build_object('sub',(select mgr_u from ctx),'role','authenticated')::text, true);
select 'approve_all='||portal_manager_approve_rep((select rep_id from portal_requests_list('under_manager') limit 1));
select set_config('request.jwt.claims', json_build_object('sub',(select adm_u from ctx),'role','authenticated')::text, true);
select 'sfe_sees='||count(*) from portal_requests_list('under_sfe');
select 'progress='||portal_sfe_decide((select array_agg(id) from portal_requests_list('under_sfe')),'progress',null);
select 'complete='||portal_sfe_decide((select array_agg(id) from portal_requests_list('in_progress')),'complete',null);
select 'export='||count(*)||' acc_type_id='||max(crm_account_type_id)||' terr_id='||max(crm_territory_id) from portal_export_rows((select array_agg(id) from portal_requests_list('completed')));
select set_config('request.jwt.claims', json_build_object('sub',(select rep_u from ctx),'role','authenticated')::text, true);
select 'rep_notifs='||count(*) from portal_notifications_list();
select 'history='||string_agg(to_status,'>' order by created_at) from portal_status_history((select id from portal_requests_list(null) limit 1));
rollback;
