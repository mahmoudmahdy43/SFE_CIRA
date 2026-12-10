import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { Loader2, Search, X } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/misc'
import { myDoctors, saveItem, type Lookups, type MyDoctor, type PortalMe, type PortalRequest } from './api'
import { AM_PREFIXES, DOCTOR_TYPES, POLY_PREFIXES, addressProblem, cleanName, fieldMap, nameProblem, phoneProblem } from './portalLogic'

export const selectCls = 'h-10 w-full rounded-control border bg-card px-3 text-sm disabled:opacity-50'

export function Field({ label, required, hint, children }: { label: string; required?: boolean; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">
        {label} {required && <span className="text-danger">*</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  )
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal aria-label={title} className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card p-5 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-control p-1 hover:bg-muted" aria-label="Close"><X className="h-5 w-5" /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

const Err = ({ t }: { t: string | null }) => (t ? <div role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{t}</div> : null)

/** Add (or edit a draft / "edit requested" item of) an account of one type. */
export function ItemForm({ me, lookups, accountType, item, onSaved, onClose }: {
  me: PortalMe; lookups: Lookups; accountType: string; item?: PortalRequest; onSaved: () => void; onClose: () => void
}) {
  const cfg = useMemo(() => fieldMap(lookups.fields, accountType), [lookups.fields, accountType])
  const [f, setF] = useState({
    doctor_name: item?.doctor_name ?? '', account_name: item?.account_name ?? '', department: item?.department ?? '',
    address: item?.address ?? '', phone: item?.phone ?? '', territory: item?.territory ?? '', brick: item?.brick ?? '',
    speciality: item?.speciality ?? '', class: item?.class ?? '', notes: item?.notes ?? '',
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }))
  const bricks = me.territories?.find((t) => t.name === f.territory)?.bricks ?? []
  const show = (k: string) => cfg[k]?.visible !== false
  const req = (k: string) => cfg[k]?.required === true
  const lab = (k: string, d: string) => cfg[k]?.label && cfg[k].label !== k ? cfg[k].label : d
  const cleaned = cleanName(f.doctor_name)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    const problems = [
      show('doctor_name') ? nameProblem(f.doctor_name, lab('doctor_name', 'Doctor name')) : null,
      addressProblem(f.address),
      f.phone.trim() ? phoneProblem(f.phone) : null,
    ].filter(Boolean)
    if (problems.length) return setErr(problems[0])
    setBusy(true)
    try {
      await saveItem({ kind: 'add', id: item?.id, account_type: accountType, ...f, doctor_name: show('doctor_name') ? cleaned : '' })
      onSaved()
      onClose()
    } catch (x) {
      setErr((x as Error).message)
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {show('doctor_name') && (
        <Field label={lab('doctor_name', 'Doctor name')} required={req('doctor_name')}
          hint={f.doctor_name && cleaned !== f.doctor_name.trim() ? `سيتم الحفظ باسم: ${cleaned}` : 'اكتب اسم الدكتور ثنائيًا على الأقل، بدون ألقاب'}>
          <Input required={req('doctor_name')} value={f.doctor_name} onChange={(e) => set('doctor_name', e.target.value)} />
        </Field>
      )}
      {show('account_name') && <Field label={lab('account_name', 'Account name')} required={req('account_name')}><Input required={req('account_name')} value={f.account_name} onChange={(e) => set('account_name', e.target.value)} /></Field>}
      {show('department') && <Field label={lab('department', 'Department')} required={req('department')}><Input required={req('department')} value={f.department} onChange={(e) => set('department', e.target.value)} /></Field>}
      <Field label="Address" required hint="اكتب اسم الشارع والمنطقة وعلامة مميزة"><Input required placeholder="اسم الشارع، المنطقة، علامة مميزة" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
      <Field label="Phone" required={req('phone')} hint="Optional — Egyptian mobile (01x) or landline with area code"><Input required={req('phone')} inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Box"><Input disabled value={me.box ?? ''} /></Field>
        <Field label="Territory" required>
          <select className={selectCls} required value={f.territory} onChange={(e) => setF((p) => ({ ...p, territory: e.target.value, brick: '' }))}>
            <option value="">Select…</option>
            {(me.territories ?? []).map((t) => <option key={t.name}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Brick" required>
          <select className={selectCls} required disabled={!f.territory} value={f.brick} onChange={(e) => set('brick', e.target.value)}>
            <option value="">Select…</option>
            {bricks.map((b) => <option key={b}>{b}</option>)}
          </select>
        </Field>
        {show('speciality') && (
          <Field label="Speciality" required={req('speciality')}>
            <select className={selectCls} required={req('speciality')} value={f.speciality} onChange={(e) => set('speciality', e.target.value)}>
              <option value="">Select…</option>
              {lookups.specialities.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
        )}
        {show('class') && (
          <Field label="Class" required={req('class')}>
            <select className={selectCls} required={req('class')} value={f.class} onChange={(e) => set('class', e.target.value)}>
              <option value="">Select…</option>
              {lookups.classes.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        )}
      </div>
      <Field label="Notes" hint="Optional — e.g. the account already exists on the system"><Input value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
      <Err t={err} />
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {item ? 'Save changes' : 'Save as draft'}
      </Button>
    </form>
  )
}

const EDIT_FIELDS: [string, string][] = [['doctor_name', 'Doctor name'], ['phone', 'Phone'], ['address', 'Address']]

/** Pick one of MY doctors, then deactivate it or change allowed fields. */
export function DoctorActionForm({ kind, me, lookups, item, onSaved, onClose }: {
  kind: 'deactivate' | 'edit'; me: PortalMe; lookups: Lookups; item?: PortalRequest; onSaved: () => void; onClose: () => void
}) {
  const [q, setQ] = useState('')
  const [fType, setFType] = useState('')
  const [fTerr, setFTerr] = useState('')
  const [fBrick, setFBrick] = useState('')
  const [list, setList] = useState<MyDoctor[]>([])
  const [pick, setPick] = useState<MyDoctor | null>(item?.doctor_id ? { doctor_id: item.doctor_id, doctor_name: item.current_doctor ?? '', account_name: null, account_type: null, speciality: null, class: null, brick: null, territory: null } : null)
  const oldReason = item?.reason ?? ''
  const [reason, setReason] = useState(lookups.deact_reasons.includes(oldReason) ? oldReason : oldReason.startsWith('Other: ') ? 'Other' : '')
  const [reasonText, setReasonText] = useState(oldReason.startsWith('Other: ') ? oldReason.slice(7) : '')
  const [ch, setCh] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(item?.changes ?? {}).map(([k, v]) => [k, v.new])))
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const setC = (k: string, v: string) => setCh((p) => ({ ...p, [k]: v }))
  const bricks = me.territories?.find((t) => t.name === ch.territory)?.bricks ?? []

  useEffect(() => {
    if (pick) return
    const t = setTimeout(() => { myDoctors(q, { type: fType, territory: fTerr, brick: fBrick }).then(setList).catch((x) => setErr((x as Error).message)) }, 250)
    return () => clearTimeout(t)
  }, [q, fType, fTerr, fBrick, pick])
  const filterBricks = me.territories?.find((t) => t.name === fTerr)?.bricks ?? []

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!pick) return
    setErr(null)
    const changes = Object.fromEntries(Object.entries(ch).filter(([, v]) => v.trim() !== ''))
    if (kind === 'edit') {
      const p = [changes.doctor_name ? nameProblem(changes.doctor_name, 'Doctor name') : null, changes.phone ? phoneProblem(changes.phone) : null, changes.address ? addressProblem(changes.address) : null].find(Boolean)
      if (p) return setErr(p)
      if (Object.keys(changes).length === 0) return setErr('Change at least one field')
    }
    setBusy(true)
    try {
      await saveItem({ kind, id: item?.id, doctor_id: pick.doctor_id, reason, reason_text: reasonText, changes: kind === 'edit' ? changes : null, notes })
      onSaved()
      onClose()
    } catch (x) {
      setErr((x as Error).message)
    }
    setBusy(false)
  }

  if (!pick) {
    return (
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input className="h-10 pl-9" autoFocus placeholder="Search doctor or account in your list…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <select className={selectCls} aria-label="Account type" value={fType} onChange={(e) => setFType(e.target.value)}>
            <option value="">All account types</option>{DOCTOR_TYPES.map((t) => <option key={t}>{t}</option>)}
          </select>
          <select className={selectCls} aria-label="Territory" value={fTerr} onChange={(e) => { setFTerr(e.target.value); setFBrick('') }}>
            <option value="">All territories</option>{(me.territories ?? []).map((t) => <option key={t.name}>{t.name}</option>)}
          </select>
          <select className={selectCls} aria-label="Brick" disabled={!fTerr} value={fBrick} onChange={(e) => setFBrick(e.target.value)}>
            <option value="">All bricks</option>{filterBricks.map((b) => <option key={b}>{b}</option>)}
          </select>
        </div>
        <div className="text-xs text-muted-foreground">{list.length} doctor(s){list.length >= 200 ? ' — showing the first 200, narrow the filters' : ''}</div>
        <Err t={err} />
        <ul className="divide-y rounded-card border">
          {list.map((d) => (
            <li key={d.doctor_id}>
              <button type="button" className="w-full px-3 py-2.5 text-left hover:bg-muted" onClick={() => setPick(d)}>
                <div className="text-sm font-medium">{d.doctor_name}</div>
                <div className="text-xs text-muted-foreground">{[d.account_name, d.account_type, d.speciality, d.territory, d.brick].filter(Boolean).join(' · ')}</div>
              </button>
            </li>
          ))}
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-muted-foreground">No doctors found</li>}
        </ul>
      </div>
    )
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="rounded-card border bg-muted/40 p-3">
        <div className="font-medium">{pick.doctor_name}</div>
        <div className="text-xs text-muted-foreground">{[pick.account_name, pick.speciality, pick.territory, pick.brick, pick.class && `Class ${pick.class}`].filter(Boolean).join(' · ')}</div>
        {!item && <button type="button" className="mt-1 text-xs text-primary underline" onClick={() => setPick(null)}>Choose another</button>}
      </div>
      {kind === 'deactivate' ? (
        <>
          <Field label="Reason" required>
            <select className={selectCls} required value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="">Select…</option>
              {lookups.deact_reasons.map((r) => <option key={r}>{r}</option>)}
            </select>
          </Field>
          {reason === 'Other' && <Field label="Write the reason" required><Input required value={reasonText} onChange={(e) => setReasonText(e.target.value)} /></Field>}
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Fill only what must change.</p>
          {EDIT_FIELDS.map(([k, l]) => <Field key={k} label={`New ${l.toLowerCase()}`}><Input value={ch[k] ?? ''} onChange={(e) => setC(k, e.target.value)} /></Field>)}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="New speciality">
              <select className={selectCls} value={ch.speciality ?? ''} onChange={(e) => setC('speciality', e.target.value)}>
                <option value="">No change</option>{lookups.specialities.map((s) => <option key={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="New class">
              <select className={selectCls} value={ch.class ?? ''} onChange={(e) => setC('class', e.target.value)}>
                <option value="">No change</option>{lookups.classes.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="New territory">
              <select className={selectCls} value={ch.territory ?? ''} onChange={(e) => setCh((p) => ({ ...p, territory: e.target.value, brick: '' }))}>
                <option value="">No change</option>{(me.territories ?? []).map((t) => <option key={t.name}>{t.name}</option>)}
              </select>
            </Field>
            <Field label="New brick">
              <select className={selectCls} disabled={!ch.territory} value={ch.brick ?? ''} onChange={(e) => setC('brick', e.target.value)}>
                <option value="">No change</option>{bricks.map((b) => <option key={b}>{b}</option>)}
              </select>
            </Field>
          </div>
        </>
      )}
      <Field label="Notes"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Err t={err} />
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {item ? 'Save changes' : 'Save as draft'}
      </Button>
    </form>
  )
}

interface DocDraft { mode: 'name' | 'clinic'; n: string; sp: string; ph: string; cl: string }
const blankDoc = (): DocDraft => ({ mode: 'name', n: '', sp: '', ph: '', cl: '' })

/** Poly Clinics / AM Center / Hospitals: one account (name, address, territory, brick) + up to two doctors. */
export function GroupForm({ me, lookups, accountType, item, onSaved, onClose }: {
  me: PortalMe; lookups: Lookups; accountType: string; item?: PortalRequest; onSaved: () => void; onClose: () => void
}) {
  const poly = accountType === 'Poly Clinics'
  const hosp = accountType === 'Hospitals'
  const prefixes = poly ? POLY_PREFIXES : AM_PREFIXES
  const [prefix, setPrefix] = useState(item?.acct_prefix ?? prefixes[0])
  const [base, setBase] = useState(item?.acct_base ?? '')
  const [addr, setAddr] = useState(item?.address ?? '')
  const [terr, setTerr] = useState(item?.territory ?? '')
  const [brick, setBrick] = useState(item?.brick ?? '')
  const [notes, setNotes] = useState(item?.notes ?? '')
  const [docs, setDocs] = useState<DocDraft[]>(item
    ? [{ mode: item.entry_mode ?? 'name', n: item.entry_mode === 'clinic' ? '' : item.doctor_name ?? '', sp: item.speciality ?? '', ph: item.phone ?? '', cl: item.class ?? '' }]
    : [blankDoc()])
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const bricks = me.territories?.find((t) => t.name === terr)?.bricks ?? []
  const setDoc = (i: number, patch: Partial<DocDraft>) => setDocs((p) => p.map((d, j) => (j === i ? { ...d, ...patch } : d)))
  const mode = (d: DocDraft) => (poly ? 'name' : d.mode)
  const filled = (d: DocDraft) => (mode(d) === 'name' ? d.n.trim() !== '' : d.sp !== '')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!base.trim()) return setErr(`${hosp ? 'Hospital' : poly ? 'Account' : 'Center'} name is required`)
    const addrP = addressProblem(addr)
    if (addrP) return setErr(addrP)
    const todo = docs.filter((d, i) => i === 0 || filled(d))
    for (const [i, d] of todo.entries()) {
      const lab = `Doctor ${i + 1}`
      if (mode(d) === 'name') {
        const p = nameProblem(d.n, `${lab} name`); if (p) return setErr(p)
        if (!d.sp) return setErr(`${lab}: choose the speciality`)
      }
      else if (!d.sp) return setErr(`${lab}: choose the clinic speciality`)
      if (d.ph.trim()) { const p = phoneProblem(d.ph); if (p) return setErr(`${lab}: ${p}`) }
    }
    setBusy(true)
    let saved = 0
    try {
      for (const [i, d] of todo.entries()) {
        await saveItem({
          kind: 'add', id: i === 0 ? item?.id : undefined, account_type: accountType, acct_prefix: hosp ? '' : prefix, acct_base: base,
          entry_mode: mode(d), doctor_name: mode(d) === 'name' ? cleanName(d.n) : '', speciality: d.sp,
          phone: d.ph, class: d.cl, address: addr, territory: terr, brick, notes,
        })
        saved++
      }
      onSaved()
      onClose()
    } catch (x) {
      if (saved) onSaved()
      setErr(`${(x as Error).message}${saved ? ` (${saved} doctor(s) already saved as draft)` : ''}`)
    }
    setBusy(false)
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {hosp ? (
        <Field label="Hospital name" required hint="اكتب اسم المستشفى فقط">
          <Input required value={base} onChange={(e) => setBase(e.target.value)} placeholder="مثال: كليوباترا" />
        </Field>
      ) : (
        <Field label={poly ? 'Account name' : 'Contract / center name'} required hint={`اكتب اسم ${prefix === 'تعاقد' ? 'التعاقد' : prefix === 'مركز' ? 'المركز' : prefix === 'مستشفى' ? 'المستشفى' : 'المستوصف'} فقط`}>
          <div className="grid grid-cols-[7rem_1fr] gap-2">
            <select className={selectCls} value={prefix} onChange={(e) => setPrefix(e.target.value)}>{prefixes.map((p) => <option key={p}>{p}</option>)}</select>
            <Input required value={base} onChange={(e) => setBase(e.target.value)} />
          </div>
        </Field>
      )}
      <Field label="Address" required hint="اكتب اسم الشارع والمنطقة وعلامة مميزة"><Input required placeholder="اسم الشارع، المنطقة، علامة مميزة" value={addr} onChange={(e) => setAddr(e.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Box"><Input disabled value={me.box ?? ''} /></Field>
        <Field label="Territory" required>
          <select className={selectCls} required value={terr} onChange={(e) => { setTerr(e.target.value); setBrick('') }}>
            <option value="">Select…</option>{(me.territories ?? []).map((t) => <option key={t.name}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Brick" required>
          <select className={selectCls} required disabled={!terr} value={brick} onChange={(e) => setBrick(e.target.value)}>
            <option value="">Select…</option>{bricks.map((b) => <option key={b}>{b}</option>)}
          </select>
        </Field>
      </div>
      {docs.map((d, i) => (
        <div key={i} className="space-y-3 rounded-card border p-3">
          <div className="flex items-center justify-between">
            <div className="text-sm font-medium">Doctor {i + 1}</div>
            {docs.length > 1 && !item && (
              <button type="button" className="text-xs text-danger hover:underline" onClick={() => setDocs((p) => p.filter((_, j) => j !== i))}>Remove</button>
            )}
          </div>
          {!poly && (
            <div className="flex gap-1">
              {([['name', 'I have the doctor name'], ['clinic', 'No name — register the clinic']] as const).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setDoc(i, { mode: k })}
                  className={`flex-1 rounded-control border px-2 py-1.5 text-xs ${d.mode === k ? 'border-primary bg-accent' : 'bg-card'}`}>{l}</button>
              ))}
            </div>
          )}
          {mode(d) === 'name' ? (
            <>
              <Field label="Doctor name" required={i === 0} hint="اكتب اسم الدكتور ثنائيًا على الأقل، بدون ألقاب">
                <Input required={i === 0} value={d.n} onChange={(e) => setDoc(i, { n: e.target.value })} />
              </Field>
              <Field label="Speciality" required={i === 0}>
                <select className={selectCls} required={i === 0} value={d.sp} onChange={(e) => setDoc(i, { sp: e.target.value })}>
                  <option value="">Select…</option>{lookups.clinic_specialities.map((s) => <option key={s.name} value={s.name}>{s.name} — {s.ar}</option>)}
                </select>
              </Field>
            </>
          ) : (
            <Field label="Clinic speciality" required={i === 0}>
              <select className={selectCls} required={i === 0} value={d.sp} onChange={(e) => setDoc(i, { sp: e.target.value })}>
                <option value="">Select…</option>{lookups.clinic_specialities.map((s) => <option key={s.name} value={s.name}>{s.name} — {s.ar}</option>)}
              </select>
            </Field>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Phone" hint="Optional"><Input inputMode="tel" value={d.ph} onChange={(e) => setDoc(i, { ph: e.target.value })} /></Field>
            <Field label="Class" hint="Optional">
              <select className={selectCls} value={d.cl} onChange={(e) => setDoc(i, { cl: e.target.value })}>
                <option value="">—</option>{lookups.classes.map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
          </div>
        </div>
      ))}
      {!item && (
        <button type="button" onClick={() => setDocs((p) => [...p, blankDoc()])}
          className="w-full rounded-control border-2 border-dashed border-primary/60 bg-accent py-2.5 text-sm font-medium text-accent-foreground hover:bg-accent/70">
          + Add doctor
        </button>
      )}
      <Field label="Notes" hint="Optional"><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <Err t={err} />
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} {item ? 'Save changes' : 'Save as draft'}
      </Button>
    </form>
  )
}
