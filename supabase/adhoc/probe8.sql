select m.id, m.name, (select count(*) from reps r where r.manager_id=m.id and r.status='Active') active_reps
from managers m where m.status='Active' and m.code is null;
