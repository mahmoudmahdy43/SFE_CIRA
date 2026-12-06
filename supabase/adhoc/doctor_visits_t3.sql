-- Visits of the 10 doctors in t3.xlsx, 2026-07-01 to 2026-12-04 (one row per visit; a Double visit gives a rep row + a manager row)
with want(account_id, doctor_ext_id) as (values
    ('3484','4833'),
    ('11877','16012'),
    ('10925','14878'),
    ('10964','14917'),
    ('11035','14988'),
    ('14973','21852'),
    ('14305','20940'),
    ('5261','6610'),
    ('13312','17641'),
    ('5568','6917')
)
select d.account_id, d.doctor_ext_id, d.doctor_name, d.account_name,
       v.visit_date, v.shift, v.visit_type, v.visit_root,
       coalesce(r.name, m.name) as visited_by, case when v.rep_id is not null then 'Rep' else 'Manager' end as visitor_role,
       v.territory_raw, v.members, v.notes
from want w
join doctors d on d.account_id = w.account_id and d.doctor_ext_id = w.doctor_ext_id
left join visits v on v.doctor_id = d.id and v.visit_date between date '2026-07-01' and date '2026-12-04'
left join reps r on r.id = v.rep_id
left join managers m on m.id = v.manager_id
order by d.doctor_name, v.visit_date, v.shift;
