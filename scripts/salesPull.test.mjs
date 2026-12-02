// Run: npm run test:sales-pull
import assert from 'node:assert/strict'
import { monthStart, salesFileName, salesHasRows } from '../src/features/uploads/sales/salesPullPlan.ts'
import { parseFileName } from '../src/features/uploads/sales/salesParse.ts'

let n = 0
const t = (name, fn) => { fn(); n++; console.log('ok -', name) }

t('month -> first day; bad months are refused', () => {
  assert.equal(monthStart('2026-10'), '2026-10-01')
  assert.equal(monthStart('2026-13'), null); assert.equal(monthStart('2026-1'), null); assert.equal(monthStart(''), null)
})
t('file name is "<month>_<line>.xls", which the sales wizard reads back', () => {
  assert.equal(salesFileName('2026-10', 1), '10_1.xls'); assert.equal(salesFileName('2026-03', 3), '3_3.xls')
  assert.deepEqual(parseFileName(salesFileName('2026-10', 2)), { month: 10, line: 2 })
})
t('an answer with headings only has no rows; a territory line is a row', () => {
  const head = "<table><caption>2026 Sales Analysis Report </caption><tr><th>#<th>Territory Name<th>|<th>MD Name<th>|<th>OCT<table><tr><th>S. Units</table><tr><td colspan='30'><hr></table>"
  assert.equal(salesHasRows(head), false)
  const row = "<tr align='center' style='background:#eee;'><td>T<td align='left' style='color:darkgreen;'><nobr>Alex Center 1</nobr><th width='5'>|<td><nobr>Habiba</nobr><th width='5'>|"
  assert.equal(salesHasRows(head + row), true)
})
console.log(`${n} tests passed`)
