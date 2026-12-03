select m.id, m.name, m.code, m.status,
 (select count(*) from manager_box mb where mb.manager_id=m.id and coalesce(mb.valid_to,'infinity')>=current_date) boxes,
 (select count(*) from user_roles ur where ur.manager_id=m.id) has_account
from managers m where m.code='1C0783' or m.name ilike '%hus%ain%hab%' or m.name ilike '%rola%';
