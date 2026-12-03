select m.id, m.name, l.name line, (select count(*) from boxes b where b.manager_id=m.id) boxes,
 (select string_agg(r.name, ', ') from boxes b join rep_box rb on rb.box_id=b.id and coalesce(rb.valid_to,'infinity')>=current_date join reps r on r.id=rb.rep_id and r.status='Active' where b.manager_id=m.id) reps
from managers m left join boxes bx on bx.manager_id=m.id left join lines l on l.id=bx.line_id
where m.status='Active' and m.code is null group by m.id,m.name,l.name;
