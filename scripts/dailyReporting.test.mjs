// Run: npm run test:daily
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import XLSX from 'xlsx'
import * as d from '../src/features/daily/dailyMath.ts'

let n = 0
const t = (name, fn) => { fn(); n++; console.log('ok -', name) }
// new CRM layout: "Actual Working Days" after "Working Days", "Non Field Days" replaces "Actual Field Days"
const HEADERS = ['', 'Territory Name', 'Employee', '|', 'Working Days', 'Actual Working Days', 'Daily Visits Target', 'Vacations', 'Office Work', 'Activities', 'Field Days', 'Non Field Days', 'Missing Days', 'Monthly Vists Target', 'Actual Visits', 'Direct Visits', 'Monthly call Rate', '|', 'Call Rate']
const row = (type, terr, emp, vac, off, act, visits, target = 10) => [type, terr, emp, '|', 1, 1, target, vac, off, act, 1, 0, 0, 10, visits, 0, 0, '|', 0]
const HEAD = [[], HEADERS, [], []]

t('file reading keeps only T rows and ignores D, A and Test names', () => {
  const p = d.parseReportRows([...HEAD, row('T', '', 'Ann  Lee', 0, 0, 0, 8), row('D', 'Cairo', 'Boss', 0, 0, 0, 7), row('A', 'CIRA 2', 'Line', 0, 0, 0, 4),
    row('T', '', 'Test Medical Rep', 0, 0, 0, 3), row('T', '', 'Bob', 1, 0, 0, 0.5), row('A', 'CIRA 3', 'Line', 0, 0, 0, 0)])
  assert.deepEqual(p.reps.map((r) => r.name), ['Ann Lee', 'Bob'])
  assert.equal(p.reps[1].visits, 0.5); assert.equal(p.reps[1].vacations, 1)
  assert.equal(p.lineFromRows, 3) // the last A row that is exactly CIRA n
})
t('headers are matched by trimmed lower-case name, extra columns are ignored, empty target = 0', () => {
  const hd = HEADERS.map((h) => (h === 'Employee' ? '  EMPLOYEE ' : h === 'Actual Visits' ? 'actual visits' : h))
  const r = row('T', '', 'Ann', 0, 0, 0, 7, ''); const p = d.parseReportRows([[], hd, r])
  assert.equal(p.reps[0].visits, 7); assert.equal(p.medianTarget, null)
})
t('a missing or renamed header gives a clear error naming the header and the file', () => {
  const hd = HEADERS.map((h) => (h === 'Actual Visits' ? 'Visits Done' : h))
  assert.throws(() => d.parseReportRows([[], hd, row('T', '', 'Ann', 0, 0, 0, 7)], 'SOP_2026.xlsx'), /SOP_2026.xlsx.*"actual visits"/)
  const old = HEADERS.filter((h) => h !== 'Office Work')
  assert.throws(() => d.parseReportRows([[], old, []], 'x.xlsx'), /"office work"/)
})
t('Pharmacy Line file: detected from its A row, same rows and cards as a CIRA line', () => {
  const p = d.parseReportRows([...HEAD, row('T', '', 'Zed', 0, 0, 0, 12, 15), row('D', 'Pharmacy Line Nonpromoted', 'Vacant', 0, 0, 0, 0), row('T', '', 'Ann', 0, 0, 0, 9, 15), row('A', 'Area Pharmacy Line', 'Vacant', 0, 0, 0, 0)])
  assert.deepEqual(d.detectFile('SOP_2026_3.xlsx', p), { shift: 'PHARMA', line: d.PHARMACY_LINE, needsChoice: false })
  const rows = d.buildPharmacyLineRows([...p.reps, { name: 'Bob', norm: 'bob', visits: 0, vacations: 0, office: 1, activities: 0 }], [])
  assert.deepEqual(rows.map((r) => [r.rep, r.pharmacy, r.office, r.reporting]), [['Ann', 9, 0, 'Reported Day'], ['Bob', 0, 1, 'Reported Day'], ['Zed', 12, 0, 'Reported Day']])
  assert.ok(rows.every((r) => r.districtManager === ''))
  const c = d.computeCards(rows)
  assert.equal(c.office, 1); assert.equal(c.avgPharmacy, 10.5)
})
t('type from the median target: >= 8 PM, <= 6 Pharmacy, in between not decided', () => {
  const med = (targets) => d.parseReportRows([...HEAD, ...targets.map((x, i) => row('T', '', 'R' + i, 0, 0, 0, 1, x))]).medianTarget
  assert.equal(med([10, 8, 10, 0]), 10) // zero targets are ignored
  assert.equal(d.shiftFromMedian(med([10, 8, 9])), 'PM'); assert.equal(d.shiftFromMedian(med([5, 5, 6])), 'PHARMA')
  assert.equal(d.shiftFromMedian(med([7, 7, 7])), null); assert.equal(d.shiftFromMedian(null), null)
})
const amRow = (emp, missing) => { const r = row('T', '', emp, 0, 0, 0, 0, 5); r[12] = missing; return r }
t('AM file: Missing Days is read, "AM" in the file name picks the AM type', () => {
  const p = d.parseReportRows([...HEAD, amRow('Ann', 0.5), amRow('Bob', 0)])
  assert.deepEqual(p.reps.map((r) => r.missing), [0.5, 0])
  assert.equal(d.detectFromName('Daily_AM_CIRA 3.xlsx').shift, 'AM'); assert.equal(d.detectFromName('SOP_2026_1.xlsx').shift, null)
  assert.equal(d.detectFromName('Pharma_AM.xlsx').shift, 'PHARMA'); assert.equal(d.detectFromName('PM_1.xlsx').shift, 'PM')
})
t('AM Missing Day joins by name; no AM file = null; prospection = 0; Unreported AM counts reps above 0', () => {
  const pm = [{ name: 'Ann', norm: 'ann', visits: 8, vacations: 0, office: 0, activities: 0, missing: 0 }, { name: 'Bob', norm: 'bob', visits: 0, vacations: 0, office: 0, activities: 0, missing: 0 }, { name: 'Cy', norm: 'cy', visits: 8, vacations: 0, office: 0, activities: 0, missing: 0 }]
  const am = [{ name: 'Ann', norm: 'ann', visits: 0, vacations: 0, office: 0, activities: 0, missing: 0.5 }, { name: 'Bob', norm: 'bob', visits: 0, vacations: 0, office: 0, activities: 0, missing: 1 }, { name: 'Cy', norm: 'cy', visits: 0, vacations: 0, office: 0, activities: 0, missing: 1 }]
  const rows = d.buildLineRows(1, pm, null, [], new Set(['cy']), am)
  assert.deepEqual(rows.map((r) => [r.rep, r.amMissing]), [['Ann', 0.5], ['Bob', 1], ['Cy', 0]])
  const c = d.computeCards(rows)
  assert.equal(c.unreportedAm, 2); assert.equal(c.unreported, 1)
  const none = d.buildLineRows(1, pm, null, [])
  assert.ok(none.every((r) => r.amMissing === null)); assert.equal(d.computeCards(none).unreportedAm, null)
})
t('cards: CIRA lines show Unreported PM / Unreported AM, the Pharmacy Line keeps Reported / Unreported Day', () => {
  const c = d.computeCards(d.buildLineRows(1, [{ name: 'Ann', norm: 'ann', visits: 8, vacations: 0, office: 0, activities: 0, missing: 0 }], null, []))
  assert.deepEqual(d.cardDefs(c, 1).map((k) => k.label).slice(0, 4), ['ACTIVE REPS', 'UNREPORTED PM', 'UNREPORTED AM', 'FOLLOW UP REQ.'])
  assert.equal(d.cardDefs(c, 1)[1].color, 'C00000'); assert.equal(d.cardDefs(c, 1)[2].value, 'No AM file')
  assert.deepEqual(d.cardDefs(c, d.PHARMACY_LINE).map((k) => k.label).slice(0, 3), ['ACTIVE REPS', 'REPORTED DAY', 'UNREPORTED DAY'])
})
const sample = (f) => d.parseReportRows(XLSX.utils.sheet_to_json(XLSX.read(readFileSync(new URL('./fixtures/' + f, import.meta.url)), { type: 'buffer' }).Sheets.sheet1, { header: 1, defval: '' }), f)
t('real samples: PM file (SOP_2026) read by header, detected from content', () => {
  const p = sample('SOP_2026.xlsx')
  assert.equal(p.reps.find((r) => r.name === 'Habiba El Ansari').visits, 10)
  assert.deepEqual(d.detectFile('SOP_2026.xlsx', p), { shift: 'PM', line: 1, needsChoice: false })
})
t('real samples: Pharmacy file (SOP_2026_1) read by header, detected from content', () => {
  const p = sample('SOP_2026_1.xlsx')
  assert.equal(p.reps.find((r) => r.name === 'Eman El Sakka').visits, 9)
  assert.equal(p.reps.find((r) => r.name === 'Kariem Khaled Mahmoud').visits, 17)
  assert.deepEqual(d.detectFile('SOP_2026_1.xlsx', p), { shift: 'PHARMA', line: 1, needsChoice: false })
})
t('real samples joined: Pharmacy Visits from the Pharmacy file, PM Visits from the PM file', () => {
  const rows = d.buildLineRows(1, sample('SOP_2026.xlsx').reps, sample('SOP_2026_1.xlsx').reps, [])
  const by = Object.fromEntries(rows.map((r) => [r.rep, r]))
  assert.equal(by['Habiba El Ansari'].pm, 10); assert.equal(by['Habiba El Ansari'].pharmacy, 5)
  assert.equal(by['Kariem Khaled Mahmoud'].pharmacy, 17)
})
t('file name rule is tried first; undecided or duplicate types become Needs a choice', () => {
  const pm = sample('SOP_2026.xlsx')
  assert.equal(d.detectFile('PM_1.xlsx', sample('SOP_2026_1.xlsx')).shift, 'PM') // name wins
  assert.equal(d.detectFile('x.xlsx', { ...pm, medianTarget: 7 }).needsChoice, true)
  const mk = (id, shift) => ({ id, line: 1, shift, auto: true, needsChoice: false })
  const out = d.flagConflicts([mk(1, 'PM'), mk(2, 'PM'), mk(3, 'PHARMA')])
  assert.deepEqual(out.map((f) => [f.shift, f.needsChoice]), [[null, true], [null, true], ['PHARMA', false]])
  assert.equal(d.flagConflicts([{ ...mk(1, 'PM'), auto: false }, { ...mk(2, 'PM'), auto: false }])[0].shift, 'PM') // set by hand: untouched
})
t('no Pharmacy file: null, "No pharmacy file" card; a file without the rep: 0', () => {
  const f = (name, visits) => ({ name, norm: d.normName(name), visits, vacations: 0, office: 0, activities: 0 })
  const rows = d.buildLineRows(1, [f('Ann', 8)], null, [])
  assert.equal(rows[0].pharmacy, null); assert.equal(d.computeCards(rows).noPharmacy, true)
  assert.equal(d.buildLineRows(1, [f('Ann', 8)], [], [])[0].pharmacy, 0)
  assert.equal(d.computeCards(d.buildLineRows(1, [f('Ann', 8)], [], [])).noPharmacy, false)
})
t('file name detection: shift and line', () => {
  assert.deepEqual(d.detectFromName('PM 1.xlsx'), { shift: 'PM', line: 1 })
  assert.deepEqual(d.detectFromName('PHARMA_3.xlsx'), { shift: 'PHARMA', line: 3 })
  assert.deepEqual(d.detectFromName('C:/x/pharma 2 (1).xlsx'), { shift: 'PHARMA', line: 2 })
  assert.deepEqual(d.detectFromName('report.xlsx'), { shift: null, line: null })
})
t('four-step status rule', () => {
  assert.equal(d.reportingStatus(5, 1, 0, 0), 'Reported Day') // 5 visits + vacation
  assert.equal(d.reportingStatus(0, 0, 1, 0), 'Reported Day')
  assert.equal(d.reportingStatus(0, 0, 0, 0), 'Unreported Day')
  assert.equal(d.reportingStatus(5, 0, 0, 0), 'Follow Up Required')
  assert.equal(d.reportingStatus(5.5, 0, 0, 0), 'Follow Up Required')
  assert.equal(d.reportingStatus(6, 0, 0, 0), 'Reported Day')
})
const f = (name, visits, vac = 0, off = 0, act = 0) => ({ name, norm: d.normName(name), visits, vacations: vac, office: off, activities: act })
const sys = (name, dm, line = 1, status = 'Active') => ({ line_id: line, line_name: `CIRA ${line}`, rep_id: 1, rep_name: name, rep_norm: d.normName(name), rep_code: null, status, district: 'X', district_manager: dm, box_name: null })

t('join PM + Pharmacy by normalised name, system match, ordering', () => {
  const rows = d.buildLineRows(1, [f('Zed  Ali', 8), f('amy lee', 0), f('Ghost', 7)], [f('Zed Ali', 3), f('Amy Lee ', 2)], [sys('Zed Ali', 'Mona'), sys('Amy Lee', 'Mona', 1, 'On Leave'), sys('Other', 'Vacant Delta West CIRA 1')])
  const by = Object.fromEntries(rows.map((r) => [r.norm, r]))
  assert.equal(by['zed ali'].pharmacy, 3); assert.equal(by['zed ali'].districtManager, 'Mona'); assert.equal(by['amy lee'].status, 'On Leave')
  assert.equal(by['ghost'].districtManager, 'Unassigned'); assert.equal(by['ghost'].status, 'Not in system'); assert.equal(by['ghost'].inSystem, false)
  assert.equal(by['ghost'].pharmacy, 0) // no Pharmacy row -> 0
  assert.deepEqual(rows.map((r) => r.districtManager), ['Mona', 'Mona', 'Unassigned'])
})
t('same name in another line only matches when unique', () => {
  const s = [sys('Sam', 'A', 2), sys('Sam', 'B', 3)]
  assert.equal(d.matchSystemRep(s, 1, 'sam'), null)
  assert.equal(d.matchSystemRep(s, 3, 'sam').district_manager, 'B')
  assert.equal(d.matchSystemRep([sys('Sam', 'A', 2)], 1, 'sam').district_manager, 'A')
})
t('cards: W = (nRep - V - O - A) + nUn + nFol, averages on W', () => {
  // 3 reported-on-visits, 1 vacation, 1 office, 1 activity, 1 unreported, 2 follow-up
  const rows = [
    ...[10, 8, 7].map((v, i) => ({ reporting: 'Reported Day', pm: v, pharmacy: 2, vacations: 0, office: 0, activities: 0, key: 'a' + i })),
    { reporting: 'Reported Day', pm: 0, pharmacy: 0, vacations: 1, office: 0, activities: 0 },
    { reporting: 'Reported Day', pm: 0, pharmacy: 0, vacations: 0, office: 1, activities: 0 },
    { reporting: 'Reported Day', pm: 0, pharmacy: 0, vacations: 0, office: 0, activities: 1 },
    { reporting: 'Unreported Day', pm: 0, pharmacy: 0, vacations: 0, office: 0, activities: 0 },
    { reporting: 'Follow Up Required', pm: 5, pharmacy: 1, vacations: 0, office: 0, activities: 0 },
    { reporting: 'Follow Up Required', pm: 4, pharmacy: 0, vacations: 0, office: 0, activities: 0 },
  ]
  const c = d.computeCards(rows)
  assert.equal(c.active, 9); assert.equal(c.reported, 8); assert.equal(c.unreported, 1); assert.equal(c.followUp, 2)
  assert.equal(c.working, 6) // (6 - 1 - 1 - 1) + 1 + 2
  assert.equal(c.avgPm, 34 / 6); assert.equal(c.avgPharmacy, 7 / 6)
  assert.equal(d.fmtAvg(c.avgPm), '5.7')
  assert.equal(c.vacations, 1); assert.equal(c.office, 1); assert.equal(c.activities, 1)
})
t('W = 0 shows a dash', () => {
  const c = d.computeCards([])
  assert.equal(c.avgPm, null); assert.equal(d.fmtAvg(c.avgPharmacy), '—')
})
t('numbers keep halves; yesterday; comment key', () => {
  assert.equal(d.fmtNum(0.5), '0.5'); assert.equal(d.fmtNum(8), '8')
  assert.equal(d.yesterdayIso(new Date(2026, 10, 1)), '2026-10-31')
  assert.equal(d.commentKey('2026-10-19', 2, 'sam lee'), 'daily-reporting:2026-10-19:2:sam lee')
})
console.log(`${n} tests passed`)

const pros = new Set(['ali new'])
t('Prospection rep: zero visits => Reported Day, comment filled, other reps unchanged', () => {
  const rows = d.buildLineRows(1, [f('Ali  New', 0), f('Bob', 0), f('Cy', 3)], [], [], pros)
  const by = Object.fromEntries(rows.map((r) => [r.norm, r]))
  assert.equal(by['ali new'].reporting, 'Reported Day'); assert.equal(by['ali new'].prospection, true)
  assert.equal(d.defaultComment(by['ali new']), 'Prospection Phase')
  assert.equal(d.defaultComment(by['bob']), ''); assert.equal(by['bob'].reporting, 'Unreported Day'); assert.equal(by['cy'].reporting, 'Follow Up Required')
})
t('Prospection beats the 6-visit rule, also under 6 visits and vacation counts normally', () => {
  const rows = d.buildLineRows(1, [f('Ali New', 4), f('Bob', 0, 1)], [], [], pros)
  assert.equal(rows.find((r) => r.norm === 'ali new').reporting, 'Reported Day')
  assert.equal(d.computeCards(rows).vacations, 1)
})
t('Prospection rep with zero visits counts as a working rep (lowers the averages)', () => {
  const rows = d.buildLineRows(1, [f('Ali New', 0), f('Bob', 10)], [], [], pros)
  const c = d.computeCards(rows)
  assert.equal(c.active, 2); assert.equal(c.reported, 2); assert.equal(c.working, 2); assert.equal(c.avgPm, 5)
})
t('names in the list but not in the files are counted as unseen', () => {
  const rows = d.buildLineRows(1, [f('Ali New', 0)], [], [], pros)
  assert.deepEqual(d.unseenProspection(['Ali  New', 'Gone Rep', 'Other'], rows), ['Gone Rep', 'Other'])
})
console.log(`${n} tests passed (incl. prospection)`)
