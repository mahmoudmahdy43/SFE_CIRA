import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCoachingSummary, toCoachingAoa } from '../src/features/uploads/coaching/coachingCrm.ts'

const page = `<table><caption>CIRA 1 Verina Abdallah () (Cairo South 8) <br/>2026-11 Coaching Report </caption><tr><td>&nbsp;<tr><td colspan='2'>Skills<tr><td style='color:darkblue;'>Q1 External and Competitor Knowledge<tr><td colspan='2' style='padding-left:60px;'><table width='100%' border='0'><tr style='color:green;'><td>(1081) 2026-11-07<td>Atef Mohamed<td><td width='100'>3<td width='100'>&nbsp;<td width='100'>&nbsp;<tr style='color:green;'><td>(1177) 2026-11-24<td>Ahmed Niazi<td><td width='100'>4<td width='100'>&nbsp;<td width='100'>&nbsp;<tr><td colspan='6'>&nbsp;<tr><th colspan='4'>&nbsp;<th width='100'>3.50<td width='100'>&nbsp;</table><tr><td><br/><tr><td style='color:darkblue;'>Q2 Customer (HCP) Knowledge<tr><td colspan='2'><table><tr><td>(1081) 2026-11-07</td><td>Atef Mohamed</td><td></td><td width='100'>4</td></tr><tr><td>(1177) 2026-11-24</td><td>Ahmed Niazi</td><td></td><td width='100'>&nbsp;</td></tr></table>`
const ctx = { team_name: 'CIRA 1', emp_id: '100', emp_name: 'Verina Abdallah', month: '2026-11' }

test('reads skill, visit id, date, evaluator and score; ignores averages and blank scores', () => {
  const r = parseCoachingSummary(page, ctx)
  assert.equal(r.length, 3)
  assert.deepEqual(r.map((x) => [x.skill_code, x.visit_id, x.visit_date, x.evaluator, x.score]), [
    ['Q1', '1081', '2026-11-07', 'Atef Mohamed', '3'],
    ['Q1', '1177', '2026-11-24', 'Ahmed Niazi', '4'],
    ['Q2', '1081', '2026-11-07', 'Atef Mohamed', '4'],
  ])
  assert.equal(r[0].skill_name, 'External and Competitor Knowledge')
})
test('blank template yields nothing; file rows have the 10 headers', () => {
  assert.equal(parseCoachingSummary('<td>Q1 Product Knowledge<td>0.00', ctx).length, 0)
  assert.equal(toCoachingAoa(parseCoachingSummary(page, ctx))[0].length, 10)
})
