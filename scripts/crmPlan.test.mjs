// Run: npm run test:crm-plan
import assert from 'node:assert/strict'
import { chunkRange, buildJobs, buildInactiveJobs, inactiveIds, fileNameFor, validRange, daysBetween } from '../src/features/uploads/visits/crmPlan.ts'
import { guessLineNumber } from '../src/features/uploads/visits/rawVisitsParse.ts'
import { parseDroppedFile } from '../src/features/uploads/visits/territoryParse.ts'
import fs from 'node:fs'

let n = 0
const t = (name, fn) => { fn(); n++; console.log('ok -', name) }

t('chunkRange splits into weeks and clips the last one', () => {
  assert.deepEqual(chunkRange('2026-11-01', '2026-11-16'), [
    { from: '2026-11-01', to: '2026-11-07' }, { from: '2026-11-08', to: '2026-11-14' }, { from: '2026-11-15', to: '2026-11-16' }])
  assert.deepEqual(chunkRange('2026-11-30', '2026-12-01'), [{ from: '2026-11-30', to: '2026-12-01' }])
})
t('buildJobs: visits before gps, per line and chunk, teams mapped', () => {
  const j = buildJobs([2, 3], '2026-11-01', '2026-11-10', true)
  assert.equal(j.length, 8)
  assert.deepEqual(j[0], { job: { kind: 'visits', team: 3, from: '2026-11-01', to: '2026-11-07' }, line: 2 })
  assert.equal(j[1].job.kind, 'gps')
  assert.equal(j[4].job.team, 4)
  assert.equal(buildJobs([1], '2026-11-01', '2026-11-07', false).length, 1)
  assert.equal(buildJobs([], '2026-11-01', '2026-11-07', true).length, 0)
})
t('validRange', () => {
  assert.equal(validRange('2026-11-01', '2026-11-30'), null)
  assert.match(validRange('2026-11-05', '2026-11-01'), /after/)
  assert.match(validRange('2026-01-01', '2026-12-31'), /at most/)
  assert.match(validRange('', '2026-11-01'), /both/)
  assert.equal(daysBetween('2026-11-01', '2026-11-30'), 30)
})
t('file names suggest the line and stay unique', () => {
  const a = fileNameFor('visits', 2, '2026-11-01', '2026-11-07')
  assert.equal(guessLineNumber(a), 2)
  assert.equal(guessLineNumber(fileNameFor('gps', 3, '2026-11-01', '2026-11-07')), 3)
  assert.notEqual(a, fileNameFor('gps', 2, '2026-11-01', '2026-11-07'))
})
const gpsPath = process.env.GPS_SAMPLE
if (gpsPath && fs.existsSync(gpsPath)) {
  t('a real GPS report is recognised by the wizard parser', () => {
    const d = parseDroppedFile('gps_c_1_x.xls', fs.readFileSync(gpsPath, 'utf8'))
    assert.equal(d.kind, 'gps')
    assert.ok(d.gps.rows.length > 1000)
  })
}
console.log(`${n} tests passed`)

t('inactive people: ids only in the other status lists; one job per person for the whole range; file name carries the employee', () => {
  assert.deepEqual(inactiveIds({ 1: [{ id: 5 }, { id: 6 }], 0: [{ id: 5 }, { id: 6 }, { id: 9 }, { id: 8 }], 2: [{ id: 9 }] }), [8, 9])
  assert.deepEqual(inactiveIds({ 1: [{ id: 5 }] }), [])
  const j = buildInactiveJobs([2, 3], '2026-11-01', '2026-11-30', true, { 3: [8, 9], 4: [7] })
  assert.equal(j.length, 6) // line 2 (team 3): 2 people x (visits + gps); line 3 (team 4): 1 x 2
  assert.deepEqual(j[0], { job: { kind: 'visits', team: 3, from: '2026-11-01', to: '2026-11-30', emp: 8 }, line: 2 })
  assert.equal(buildInactiveJobs([1], '2026-11-01', '2026-11-30', true, { 3: [8] }).length, 0)
  assert.equal(guessLineNumber(fileNameFor('visits', 2, '2026-11-01', '2026-11-30', 8)), 2)
  assert.notEqual(fileNameFor('visits', 2, '2026-11-01', '2026-11-30', 8), fileNameFor('visits', 2, '2026-11-01', '2026-11-30'))
})
