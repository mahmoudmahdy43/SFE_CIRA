import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { AlertTriangle, Loader2, Search, X } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/misc'
import { dupCheck, myDoctors, saveItem, type Lookups, type MyDoctor, type PortalMe, type PortalRequest } from './api'
import { addressProblem, cleanName, fieldMap, nameProblem, phoneProblem } from './portalLogic'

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
  const [dups, setDups] = useState<{ source: string; name: string; detail: string }[]>([])
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }))
  const bricks = me.territories?.find((t) => t.name === f.territory)?.bricks ?? []
  const show = (k: string) => cfg[k]?.visible !== false
  const req = (k: string) => cfg[k]?.required === true
  const lab = (k: string, d: string) => cfg[k]?.label && cfg[k].label !== k ? cfg[k].label : d
  const cleaned = cleanName(f.doctor_name)

  const checkDup = async () => {
    if (!show('doctor_name') || cleaned.split(' ').length < 2) return setDups([])
    try { setDups((await dupCheck(f.doctor_name, f.brick || null)).filter((d) => !(item && d.source === 'pending request' && d.name === item.doctor_name))) } catch { /* warning only */ }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    const problems = [
      show('doctor_name') ? nameProblem(f.doctor_name, lab('doctor_name', 'Doctor name')) : null,
      addressProblem(f.address),
      phoneProblem(f.phone),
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
          hint={f.doctor_name && cleaned !== f.doctor_name.trim() ? `Will be saved as: ${cleaned}` : 'Full name, no Dr / د. / دكتور / أ.د'}>
          <Input required={req('doctor_name')} value={f.doctor_name} onChange={(e) => set('doctor_name', e.target.value)} onBlur={() => void checkDup()} />
        </Field>
      )}
      {show('account_name') && <Field label={lab('account_name', 'Account name')} required={req('account_name')}><Input required={req('account_name')} value={f.account_name} onChange={(e) => set('account_name', e.target.value)} /></Field>}
      {show('department') && <Field label={lab('department', 'Department')} required={req('department')}><Input required={req('department')} value={f.department} onChange={(e) => set('department', e.target.value)} /></Field>}
      {dups.length > 0 && (
        <div className="space-y-1 rounded-control bg-warning-soft px-3 py-2 text-sm text-warning">
          <div className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-4 w-4" aria-hidden /> Similar name already exists — you can still save (explain in Notes)</div>
          {dups.map((d, i) => <div key={i} className="text-xs">{d.source}: {d.name} · {d.detail}</div>)}
        </div>
      )}
      <Field label="Address" required hint="At least 10 characters"><Input required value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
      <Field label="Phone" required hint="Egyptian mobile (01x) or landline with area code"><Input required inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Box"><Input disabled value={me.box ?? ''} /></Field>
        <Field label="Territory" required>
          <select className={selectCls} required value={f.territory} onChange={(e) => setF((p) => ({ ...p, territory: e.target.value, brick: '' }))}>
            <option value="">Select…</option>
            {(me.territories ?? []).map((t) => <option key={t.name}>{t.name}</option>)}
          </select>
        </Field>
        <Field label="Brick" required>
          <select className={selectCls} required disabled={!f.territory} value={f.brick} onChange={(e) => set('brick', e.target.value)} onBlur={() => void checkDup()}>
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
  const [list, setList] = useState<MyDoctor[]>([])
  const [pick, setPick] = useState<MyDoctor | null>(item?.doctor_id ? { doctor_id: item.doctor_id, doctor_name: item.current_doctor ?? '', account_name: null, account_type: null, speciality: null, class: null, brick: null } : null)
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
    const t = setTimeout(() => { myDoctors(q).then(setList).catch((x) => setErr((x as Error).message)) }, 250)
    return () => clearTimeout(t)
  }, [q, pick])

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
        <Err t={err} />
        <ul className="divide-y rounded-card border">
          {list.map((d) => (
            <li key={d.doctor_id}>
              <button type="button" className="w-full px-3 py-2.5 text-left hover:bg-muted" onClick={() => setPick(d)}>
                <div className="text-sm font-medium">{d.doctor_name}</div>
                <div className="text-xs text-muted-foreground">{[d.account_name, d.account_type, d.speciality, d.brick].filter(Boolean).join(' · ')}</div>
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
        <div className="text-xs text-muted-foreground">{[pick.account_name, pick.speciality, pick.brick, pick.class && `Class ${pick.class}`].filter(Boolean).join(' · ')}</div>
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
