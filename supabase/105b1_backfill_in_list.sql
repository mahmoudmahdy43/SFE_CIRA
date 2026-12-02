-- 105b1: fill visits.in_list for these months (run the 3 batches one after the other; each is a single result row)
select visits_set_in_list(date '2026-01-01', date '2026-01-31') + visits_set_in_list(date '2026-02-01', date '2026-02-28') + visits_set_in_list(date '2026-03-01', date '2026-03-31') + visits_set_in_list(date '2026-04-01', date '2026-04-30') as rows_in_list;
