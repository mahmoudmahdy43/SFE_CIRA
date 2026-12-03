\pset format unaligned
\pset tuples_only on
begin;
create temp table ctx as select ur.user_id rep_u from user_roles ur where ur.role='rep' and portal_rep_box(ur.rep_id) is not null order by ur.rep_id limit 1;
grant select on ctx to authenticated;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub',(select rep_u from ctx),'role','authenticated')::text, true);
create temp table me as select portal_me() m;
grant select on me to authenticated;
select 'hosp_named='||(select account_name||' | '||doctor_name||' | spec='||coalesce(speciality,'null')||' | phone='||coalesce(phone,'null') from portal_requests_list('draft') where id = portal_save_item(jsonb_build_object('kind','add','account_type','Hospitals','acct_base','المطرية','entry_mode','name','doctor_name','د. سامي محمود','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))));
select 'hosp_clinic='||(select account_name||' | '||doctor_name||' | spec='||speciality from portal_requests_list('draft') where id = portal_save_item(jsonb_build_object('kind','add','account_type','Hospitals','acct_base','المطرية','entry_mode','clinic','speciality','IM','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))));
select 'am_clinic='||(select account_name from portal_requests_list('draft') where id = portal_save_item(jsonb_build_object('kind','add','account_type','AM Center','acct_prefix','تعاقد','acct_base','الشروق','entry_mode','clinic','speciality','PLASTIC SURGERY','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))));
select 'poly='||(select account_name||' | '||doctor_name from portal_requests_list('draft') where id = portal_save_item(jsonb_build_object('kind','add','account_type','Poly Clinics','acct_prefix','مستوصف','acct_base','النور','entry_mode','clinic','doctor_name','محمد علي حسن','phone','01012345678','class','A','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))));
select 'clinics_nophone='||(select doctor_name from portal_requests_list('draft') where id = portal_save_item(jsonb_build_object('kind','add','account_type','Clinics','doctor_name','منى سعد','speciality','Derma','address','12 شارع المطرية القاهرة','territory',(select m->'territories'->0->>'name' from me),'brick',(select m->'territories'->0->'bricks'->>0 from me))));
rollback;
