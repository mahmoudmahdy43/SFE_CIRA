// Run: npm run test:report-sections
import assert from 'node:assert/strict'
import { SECTIONS, sectionOfTab, visibleTabs, pickTab, legacyReportsTarget } from '../src/features/reports/sections.ts'

let n = 0
const t = (name, fn) => { fn(); n++; console.log('ok -', name) }

t('every tab lives in exactly one section', () => {
  const all = SECTIONS.flatMap((s) => s.tabs.map((x) => x.value))
  assert.equal(new Set(all).size, all.length)
  assert.equal(all.length, 17) // the 17 tabs the Reports page had
})
t('the proposed grouping', () => {
  assert.equal(sectionOfTab('call-rate'), 'visits'); assert.equal(sectionOfTab('suspicious'), 'visits')
  assert.equal(sectionOfTab('sales-by-employee'), 'sales'); assert.equal(sectionOfTab('speciality-roi'), 'sales')
  assert.equal(sectionOfTab('coaching-ft'), 'coaching'); assert.equal(sectionOfTab('nope'), null)
})
t('admin-only tabs are hidden from others', () => {
  assert.ok(!visibleTabs('visits', false).some((x) => x.value === 'suspicious'))
  assert.ok(visibleTabs('sales', true).some((x) => x.value === 'sales-by-employee'))
  assert.deepEqual(visibleTabs('sales', false).map((x) => x.value), ['sales', 'speciality-roi'])
})
t('pickTab: requested when allowed, else the first', () => {
  assert.equal(pickTab('visits', 'kpi-rep', false), 'kpi-rep')
  assert.equal(pickTab('visits', 'suspicious', false), 'employee-performance')
  assert.equal(pickTab('visits', 'coaching', true), 'employee-performance')
  assert.equal(pickTab('coaching', null, false), 'coaching')
})
t('old /reports links go to the owning section and keep their query', () => {
  assert.equal(legacyReportsTarget('?tab=suspicious&month=2026-11-01'), '/reports/visits?tab=suspicious&month=2026-11-01')
  assert.equal(legacyReportsTarget('?tab=coaching-ft'), '/reports/coaching?tab=coaching-ft')
  assert.equal(legacyReportsTarget(''), '/reports/visits')
})
console.log(`${n} tests passed`)
