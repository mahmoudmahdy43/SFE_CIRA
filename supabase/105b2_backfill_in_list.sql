-- 105b2: fill visits.in_list for these months (run the 3 batches one after the other; each is a single result row)
select visits_set_in_list(date '2026-05-01', date '2026-05-31') + visits_set_in_list(date '2026-06-01', date '2026-06-30') + visits_set_in_list(date '2026-07-01', date '2026-07-31') + visits_set_in_list(date '2026-08-01', date '2026-08-31') as rows_in_list;
