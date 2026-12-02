-- 105b3: fill visits.in_list for these months (run the 3 batches one after the other; each is a single result row)
select visits_set_in_list(date '2026-09-01', date '2026-09-30') + visits_set_in_list(date '2026-10-01', date '2026-10-31') + visits_set_in_list(date '2026-11-01', date '2026-11-30') + visits_set_in_list(date '2026-12-01', date '2026-12-31') as rows_in_list;
