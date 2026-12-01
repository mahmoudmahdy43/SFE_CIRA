-- Run in the Supabase SQL Editor (no data changes).
-- =====================================================================
-- SFE Hub | 104_suspicious_pharmacy_detail.sql   (run AFTER 103; fixes "Could not choose the best candidate function")
-- 103 had created a second suspicious_cluster_detail_v2 next to the one already in the database (different argument types), so the call was ambiguous.
-- This removes that extra copy and patches the ORIGINAL function in place: the shift filter also accepts PHARMACY, and the Shift text of an account
-- visited in several shifts lists them ('AM/PHARMACY'). Everything else of the original function is kept exactly as it is.
-- Safe to re-run. If it raises "nothing to patch", the function was already patched or has a different shape: tell Claude.
-- =====================================================================
drop function if exists suspicious_cluster_detail_v2(int, numeric, numeric, date, date, text[], text);

do $$
declare r record; def text; new_def text; n int := 0;
begin
  for r in select p.oid from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
            where ns.nspname = 'public' and p.proname = 'suspicious_cluster_detail_v2' loop
    def := pg_get_functiondef(r.oid);
    new_def := regexp_replace(def, 'shift_group\s+in\s*\(\s*''AM''\s*,\s*''PM''\s*\)', 'shift_group in (''AM'', ''PM'', ''PHARMACY'')', 'g');
    new_def := regexp_replace(new_def, 'case\s+when\s+count\(distinct\s+sg\)\s*>\s*1\s+then\s+''PM/AM''\s+else\s+max\(sg\)\s+end', 'string_agg(distinct sg, ''/'' order by sg)', 'g');
    if new_def <> def then execute new_def; n := n + 1; end if;
  end loop;
  if n = 0 then raise exception 'nothing to patch: suspicious_cluster_detail_v2 is already patched or has a different shape'; end if;
  raise notice 'patched % function(s)', n;
end $$;

select proname, pg_get_function_identity_arguments(oid) as args,
       pg_get_functiondef(oid) like '%PHARMACY%' as allows_pharmacy
  from pg_proc where proname = 'suspicious_cluster_detail_v2';
