import assert from 'node:assert/strict'
import { loginEmail, pinToPassword, hasTitlePrefix, pinProblem, cleanName, normName, nameProblem, phoneProblem, addressProblem, normPhone, fieldMap, countByStatus } from '../src/features/portal/portalLogic.ts'

assert.equal(loginEmail('rep', ' 1C0813 '), 'rep-1c0813@portal.cira.app')
assert.equal(loginEmail('dm', 'M-12'), 'dm-m12@portal.cira.app')
assert.equal(pinToPassword('1234'), 'cira-1234')
for (const n of ['د. أحمد', 'دكتور محمد', 'أ.د سامي', 'Dr. Ali', 'dr ali', 'دكتورة منى']) assert.ok(hasTitlePrefix(n), n)
for (const n of ['أحمد دكتور', 'Drake Ali', 'محمد']) assert.ok(!hasTitlePrefix(n), n)
assert.equal(pinProblem('1234'), null)
assert.ok(pinProblem('12'))
assert.ok(pinProblem('12ab'))

// name cleaning (mirrors portal_clean_name in SQL)
assert.equal(cleanName('د. أحمد  محمد 12'), 'أحمد محمد')
assert.equal(cleanName('دكتور محمد علي'), 'محمد علي')
assert.equal(cleanName('Dr. Ahmed   Ali'), 'Ahmed Ali')
assert.equal(cleanName('أ.د سامي حسن'), 'سامي حسن')
assert.equal(cleanName('د.منى سعد'), 'منى سعد')
assert.equal(cleanName('Prof. Hany Adel'), 'Hany Adel')
assert.equal(cleanName('  محمد   علي  '), 'محمد علي')
assert.equal(normName('أحمد مصطفى هدى'), 'احمد مصطفي هدي')
assert.equal(nameProblem('محمد'), 'Name must have at least first and second name')
assert.ok(nameProblem('Ahmed محمد'))
assert.equal(nameProblem('محمد علي'), null)
assert.ok(nameProblem('  '))

// phone / address
assert.equal(normPhone('٠١٠١٢٣٤٥٦٧٨'), '01012345678')
assert.equal(phoneProblem('01012345678'), null)
assert.equal(phoneProblem('0482345678'), null)
assert.ok(phoneProblem('12345'))
assert.ok(phoneProblem('01312345678'))
assert.ok(addressProblem('short'))
assert.equal(addressProblem('12 El Nasr street'), null)

// config + counts
const cfg = fieldMap([{ account_type: 'Pharmacy', field: 'speciality', visible: false, required: false, label: 'Speciality' }], 'Pharmacy')
assert.equal(cfg.speciality.visible, false)
assert.deepEqual(countByStatus([{ status: 'draft' }, { status: 'draft' }, { status: 'completed' }]), { draft: 2, completed: 1 })
console.log('portal ok')
