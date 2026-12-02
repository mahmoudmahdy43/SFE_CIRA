import assert from 'node:assert/strict'
import { loginEmail, pinToPassword, hasTitlePrefix, pinProblem } from '../src/features/portal/portalLogic.ts'

assert.equal(loginEmail('rep', ' 1C0813 '), 'rep-1c0813@portal.cira.app')
assert.equal(loginEmail('dm', 'M-12'), 'dm-m12@portal.cira.app')
assert.equal(pinToPassword('1234'), 'cira-1234')
assert.ok(pinToPassword('1234').length >= 6)
for (const n of ['د. أحمد', 'دكتور محمد', 'أ.د سامي', 'Dr. Ali', 'dr ali', 'دكتورة منى']) assert.ok(hasTitlePrefix(n), n)
for (const n of ['أحمد دكتور', 'Drake Ali', 'محمد']) assert.ok(!hasTitlePrefix(n), n)
assert.equal(pinProblem('1234'), null)
assert.ok(pinProblem('12'))
assert.ok(pinProblem('12ab'))
console.log('portal ok')
