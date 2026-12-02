\pset format unaligned
select 'hash_ok='||(extensions.crypt('cira-1234', encrypted_password)=encrypted_password) from auth.users where email='rep-1c0038@portal.cira.app';
begin;
select set_config('request.jwt.claims', json_build_object('sub',(select id from auth.users where email='rep-1c0038@portal.cira.app'),'role','authenticated')::text, true);
set local role authenticated;
select 'me='||(portal_me()->>'name')||' box='||(portal_me()->>'box')||' terr='||jsonb_array_length(portal_me()->'territories');
select 'docs='||count(*) from portal_my_doctors('');
select 'direct_doctors_visible='||count(*) from doctors;
select 'submit_id='||portal_submit(jsonb_build_object('kind','add','account_type','Clinics','doctor_name','Test Doctor','address','x st','phone','010','territory',(portal_me()->'territories'->0->>'name'),'brick',(portal_me()->'territories'->0->'bricks'->>0),'speciality','Derma','class','B'));
select 'bad_title='||coalesce((select 'allowed'),'');
rollback;
