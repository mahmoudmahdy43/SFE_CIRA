\pset format unaligned
\pset tuples_only on
begin;
create temp table ctx as select ur.user_id rep_u from user_roles ur where ur.role='rep' and portal_rep_box(ur.rep_id) is not null order by ur.rep_id limit 1;
grant select on ctx to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub',(select rep_u from ctx),'role','authenticated')::text, true);
create temp table me as select portal_me() m;
grant select on me to authenticated;
create temp table t_hosp_named as select portal_save_item(jsonb_build_object('kind','add','account_type','Hospitals','acct_base','المطرية','entry_mode','name','doctor_name','د. سامي محمود','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))) id;
grant select on t_hosp_named to authenticated;
select 'hosp_named='||account_name||' | '||coalesce(doctor_name,'null')||' | spec='||coalesce(speciality,'null')||' | phone='||coalesce(phone,'null') from portal_requests_list('draft') where id=(select id from t_hosp_named);
create temp table t_hosp_clinic as select portal_save_item(jsonb_build_object('kind','add','account_type','Hospitals','acct_base','المطرية','entry_mode','clinic','speciality','IM','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))) id;
grant select on t_hosp_clinic to authenticated;
select 'hosp_clinic='||account_name||' | '||coalesce(doctor_name,'null')||' | spec='||coalesce(speciality,'null')||' | phone='||coalesce(phone,'null') from portal_requests_list('draft') where id=(select id from t_hosp_clinic);
create temp table t_am_clinic as select portal_save_item(jsonb_build_object('kind','add','account_type','AM Center','acct_prefix','تعاقد','acct_base','الشروق','entry_mode','clinic','speciality','PLASTIC SURGERY','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))) id;
grant select on t_am_clinic to authenticated;
select 'am_clinic='||account_name||' | '||coalesce(doctor_name,'null')||' | spec='||coalesce(speciality,'null')||' | phone='||coalesce(phone,'null') from portal_requests_list('draft') where id=(select id from t_am_clinic);
create temp table t_poly as select portal_save_item(jsonb_build_object('kind','add','account_type','Poly Clinics','acct_prefix','مستوصف','acct_base','النور','entry_mode','clinic','doctor_name','محمد علي حسن','phone','01012345678','class','A','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))) id;
grant select on t_poly to authenticated;
select 'poly='||account_name||' | '||coalesce(doctor_name,'null')||' | spec='||coalesce(speciality,'null')||' | phone='||coalesce(phone,'null') from portal_requests_list('draft') where id=(select id from t_poly);
create temp table t_clinics_nophone as select portal_save_item(jsonb_build_object('kind','add','account_type','Clinics','doctor_name','منى سعد','speciality','Derma','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))) id;
grant select on t_clinics_nophone to authenticated;
select 'clinics_nophone='||account_name||' | '||coalesce(doctor_name,'null')||' | spec='||coalesce(speciality,'null')||' | phone='||coalesce(phone,'null') from portal_requests_list('draft') where id=(select id from t_clinics_nophone);
rollback;
