select r.code, r.name, b.name box from reps r join boxes b on b.id=portal_rep_box(r.id) where r.status='Active' order by r.code limit 2;
