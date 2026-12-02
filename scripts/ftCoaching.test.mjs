import test from 'node:test'
import assert from 'node:assert/strict'
import * as m from '../src/features/reports/ftCoachingMath.ts'

const skills = [{ code: 'Q1', name: 'Skill one' }, { code: 'Q2', name: 'Skill two' }]
const sc = (a, b) => ({ Q1: a, Q2: b })
const v = (id, date, ev, grp, s) => ({ visit_id: id, visit_date: date, month: date.slice(0, 7) + '-01', evaluator: ev, eval_group: grp, scores: s })
const pack = {
  from: '2026-11-01', to: '2026-11-01', skills,
  reps: [
    { rep_key: 'R1', rep_id: 1, rep_name: 'Rep: One/A', rep_code: '1C1', line: 'CIRA 1', manager: 'M One', box: 'Box A', visits: [
      v('1', '2026-11-03', 'M One', 'MANAGER', sc(2, 4)), v('2', '2026-11-10', 'M One', 'MANAGER', sc(4, 4)), v('3', '2026-11-20', 'Ahmed Niazi', 'TRAINING', sc(5, 3)), v('4', '2026-11-21', 'Other Trainer', 'TRAINING', sc(1, 1)) ] },
    { rep_key: 'R2', rep_id: 2, rep_name: 'Rep: One/A', rep_code: '1C2', line: 'CIRA 1', manager: 'M One', box: 'Box B', visits: [v('5', '2026-11-05', 'M One', 'MANAGER', sc(3, 3))] },
    { rep_key: 'R3', rep_id: 3, rep_name: 'Rep Three', rep_code: null, line: 'CIRA 2', manager: null, box: null, visits: [] },
  ],
}

test('roles: only Ahmed Niazi is Field Trainer; manager group is Manager; other training is Other', () => {
  assert.equal(m.roleOf('ahmed  niazi', 'TRAINING'), 'Field Trainer')
  assert.equal(m.roleOf('M One', 'MANAGER'), 'Manager')
  assert.equal(m.roleOf('Other Trainer', 'TRAINING'), 'Other')
})
test('averages are over visits: manager 4 visits-style mean, FT only Ahmed', () => {
  const r = m.repRows(pack)[0]
  assert.equal(r.mgrAvg, (2 + 4 + 4 + 4) / 4)   // two manager visits, two skills each
  assert.equal(r.ftAvg, 4)
  assert.equal(r.gap, 4 - 3.5)
  assert.equal(r.mgrVisits, 2); assert.equal(r.ftVisits, 1)
  assert.equal(m.repRows(pack)[1].ftAvg, null)
  assert.equal(m.repRows(pack)[1].gap, null)
})
test('sheet names: invalid characters removed, duplicates numbered, reserved names avoided', () => {
  assert.deepEqual(m.sheetNames(['Rep: One/A', 'Rep: One/A', 'Summary', 'x'.repeat(40)], ['Summary', 'Skills']), ['Rep One A', 'Rep One A (2)', 'Summary (2)', 'x'.repeat(31)])
})
test('workbook: Summary, Skills, About, Data, then one sheet per rep with coaching; formulas use the Data ranges', () => {
  const s = m.buildPackSheets(pack)
  assert.deepEqual(s.map((x) => x.name), ['Summary', 'Skills', 'About', 'Data', 'Rep One A', 'Rep One A (2)'])
  const data = s[3]; assert.equal(data.cells.length, 1 + 8 + 2)       // header + 4 visits x 2 skills + 1 visit x 2 skills (R2)
  const rep = s[4]; const f = rep.cells.flat().filter((c) => c.f)
  assert.ok(f.some((c) => /AVERAGEIFS\(Data!\$L\$2:\$L\$11,Data!\$A\$2:\$A\$11,"R1",Data!\$J\$2:\$J\$11,\$A\d+,Data!\$I\$2:\$I\$11,"Manager"\)/.test(c.f)))
  assert.ok(rep.cells.flat().some((c) => c.v === m.NO_EVAL) === false)
  assert.ok(s[5].cells.flat().some((c) => c.v === m.NO_EVAL))        // R2 has no Field Trainer
})

test('every sheet except Summary has a button back to the Summary near the top', () => {
  const sheets = m.buildPackSheets(pack)
  assert.ok(sheets.length >= 5)
  for (const sh of sheets) {
    const links = sh.cells.slice(0, 3).flat().filter((c) => c.link === "#'Summary'!A1")
    if (sh.name === 'Summary') assert.equal(links.length, 0)
    else { assert.equal(links.length, 1, sh.name); assert.match(links[0].v, /Back to Summary/) }
  }
})
