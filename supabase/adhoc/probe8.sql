select m.id, m.name, l.name line, string_agg(distinct b.name, ', ') boxes,
 (select string_agg(distinct r.name, ', ') from manager_box mb2 join rep_box rb on rb.box_id=mb2.box_id and coalesce(rb.valid_to,'infinity')>=current_date join reps r on r.id=rb.rep_id and r.status='Active' where mb2.manager_id=m.id and coalesce(mb2.valid_to,'infinity')>=current_date) reps
from managers m
left join manager_box mb on mb.manager_id=m.id and coalesce(mb.valid_to,'infinity')>=current_date
left join boxes b on b.id=mb.box_id left join lines l on l.id=b.line_id
where m.status='Active' and m.code is null group by m.id,m.name,l.name;
