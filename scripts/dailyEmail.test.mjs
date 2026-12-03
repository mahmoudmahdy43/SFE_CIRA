// Run: node scripts/dailyEmail.test.mjs
import assert from 'node:assert/strict'
import { buildDailyEmail } from '../src/features/daily/dailyEmail.ts'

const row = (rep, reporting) => ({ rep, reporting, districtManager: 'Boss & Co' })
const m = buildDailyEmail('2026-12-01', [{ line: 1, rows: [row('Ann', 'Unreported Day'), row('Bob', 'Reported Day'), row('Cat', 'Unreported Day')] }, { line: 2, rows: [] }, { line: 3, rows: null }])
assert.match(m.text, /CIRA 1\t2\nCIRA 2\t0\nCIRA 3\t-/)
assert.match(m.text, /\(1-12-2026\)/)
assert.ok(m.html.includes('Boss &amp; Co') && m.html.includes('Ann') && !m.html.includes('Bob'))
console.log('ok - daily e-mail body')
