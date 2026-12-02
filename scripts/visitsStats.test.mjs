import test from 'node:test'
import assert from 'node:assert/strict'
import { toStatRows, buildLayout, buildColumns, cellOf, planAccuracy, callRate, nonField, exportRows } from '../src/features/reports/visitsStatsMath.ts'

const raw = (rep, mgr, shift, o) => ({ rep_id: rep, manager: mgr, manager_id: mgr === 'M1' ? 1 : 2, box: `Box ${rep}`, rep_name: `Rep ${rep}`, line_id: 1, shift, visits: 0, planned: 0, direct: 0, single_v: 0, double_v: 0, working: 0, vac: 0, ow: 0, act: 0, field: 0, missing: 0, ...o })
const rows = toStatRows([
  raw(1, 'M1', 'AM', { visits: 40, planned: 30, direct: 10, single_v: 35, double_v: 5, working: 20, vac: 1, ow: 1, act: 0, field: 16, missing: 2 }),
  raw(1, 'M1', 'PM', { visits: 10, planned: 10, working: 20 }),
  raw(2, 'M1', 'AM', { visits: 20, planned: 10, direct: 10, working: 20, field: 18, missing: 2 }),
  raw(3, 'M2', 'AM', { visits: 5, planned: 5, working: 10, field: 5 }),
])

test('folds shifts into one row per rep', () => { assert.equal(rows.length, 3); assert.equal(rows[0].am.visits, 40); assert.equal(rows[0].pm.visits, 10) })
test('definitions', () => {
  const a = rows[0].am
  assert.equal(planAccuracy(a), 30 / 40)
  assert.equal(nonField(a), 2)
  assert.equal(callRate(a), 40 / 18)
  assert.equal(planAccuracy(rows[2].pm), null)
})
test('manager row = team sums and ratios from the sums; total row ends', () => {
  const l = buildLayout(rows)
  assert.deepEqual(l.map((x) => x.kind), ['manager', 'rep', 'rep', 'manager', 'rep', 'total'])
  assert.equal(l[0].counts.am.visits, 60)
  const acc = buildColumns().find((c) => c.id === 'acc_am')
  assert.equal(cellOf(acc, l[0]), 40 / 60)
  assert.equal(l[5].counts.am.visits, 65)
})
test('screen columns follow the "Show" list; export has all', () => {
  const cols = buildColumns()
  assert.equal(cols.length, 5 + 3 * 8 + 3 * 8 + 0) // ident 5; per shift 8 visit cols (+off-list); 8 day cols
  assert.deepEqual(cols.filter((c) => c.show && c.block === 'am').map((c) => c.header), ['Planned Visits AM', 'Visits AM', 'Off-List Visits AM', 'Plan Accuracy AM', 'Working Days AM', 'Non Field Days AM', 'Actual Field Days AM', 'Missing Days AM', 'Call Rate AM'])
  assert.equal(Object.keys(exportRows(buildLayout(rows))[1]).length, 1 + cols.length)
})
