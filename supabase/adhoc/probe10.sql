select column_name from information_schema.columns where table_name='manager_box' order by ordinal_position;
select l.name line, b.id box, b.name box_name, m.name mgr, mb.valid_from, mb.valid_to
from boxes b join lines l on l.id=b.line_id
left join manager_box mb on mb.box_id=b.id and coalesce(mb.valid_to,'infinity')>=current_date
left join managers m on m.id=mb.manager_id
where l.name ilike '%CIRA 3%' order by b.id;
select count(*) total_boxes_by_line, l.name from boxes b join lines l on l.id=b.line_id group by l.name;
