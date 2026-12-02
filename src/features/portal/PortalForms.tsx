import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { CheckCircle2, Loader2, Search } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Input } from '../../components/ui/misc'
import { cn } from '../../lib/utils'
import { myDoctors, submitRequest, type Lookups, type MyDoctor, type PortalMe } from './api'
import { hasTitlePrefix, type PortalKind } from './portalLogic'

export const selectCls = 'h-10 w-full rounded-control border bg-card px-3 text-sm disabled:opacity-50'

export function Field({ label, required, children }: { label: string; required?: boolean; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">
        {label} {required && <span className="text-danger">*</span>}
      </span>
      {children}
    </label>
  )
}

function Done({ onAgain }: { onAgain: () => void }) {
  return (
    <div className="space-y-3 py-6 text-center">
      <CheckCircle2 className="mx-auto h-10 w-10 text-success" aria-hidden />
      <p className="font-medium">Request sent to your manager</p>
      <Button onClick={onAgain}>Add another</Button>
    </div>
  )
}

export function AddForm({ me, lookups, onSent }: { me: PortalMe; lookups: Lookups; onSent: () => void }) {
  const empty = { account_type: '', doctor_name: '', account_name: '', address: '', phone: '', territory: '', brick: '', speciality: '', class: '', notes: '' }
  const [f, setF] = useState(empty)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const set = (k: keyof typeof empty, v: string) => setF((p) => ({ ...p, [k]: v }))
  const bricks = me.territories?.find((t) => t.name === f.territory)?.bricks ?? []

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (hasTitlePrefix(f.doctor_name)) return setErr('Doctor name must not start with Dr / د. / دكتور / أ.د')
    setBusy(true)
    try {
      await submitRequest({ kind: 'add' as PortalKind, ...f })
      setSent(true)
      onSent()
    } catch (x) {
      setErr((x as Error).message)
    }
    setBusy(false)
  }

  if (sent) return <Done onAgain={() => { setF(empty); setSent(false) }} />
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Account type" required>
        <select className={selectCls} required value={f.account_type} onChange={(e) => set('account_type', e.target.value)}>
          <option value="">Select…</option>
          {lookups.account_types.map((a) => <option key={a}>{a}</option>)}
        </select>
      </Field>
      <Field label="Doctor name (without Dr / د. / دكتور)" required>
        <Input required value={f.doctor_name} onChange={(e) => set('doctor_name', e.target.value)} />
      </Field>
      <Field label="Account name (clinic / hospital / pharmacy)">
        <Input value={f.account_name} onChange={(e) => set('account_name', e.target.value)} />
      </Field>
      <Field label="Address" required>
        <Input required value={f.address} onChange={(e) => set('address', e.target.value)} />
      </Field>
      <Field label="Phone" required>
        <Input required inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Box">
          <Input disabled value={me.box ?? ''} />
        </Field>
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
        <Field label="Speciality" required>
          <select className={selectCls} required value={f.speciality} onChange={(e) => set('speciality', e.target.value)}>
            <option value="">Select…</option>
            {lookups.specialities.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Field>
        <Field label="Class" required>
          <select className={selectCls} required value={f.class} onChange={(e) => set('class', e.target.value)}>
            <option value="">Select…</option>
            {lookups.classes.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Notes (e.g. the account already exists on the system)">
        <Input value={f.notes} onChange={(e) => set('notes', e.target.value)} />
      </Field>
      {err && <div role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{err}</div>}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Send to manager
      </Button>
    </form>
  )
}

/** Deactivate / edit: pick one of my own doctors, then fill the reason or the new values. */
export function ChangeForm({ kind, lookups, onSent }: { kind: 'deactivate' | 'edit'; lookups: Lookups; onSent: () => void }) {
  const [q, setQ] = useState('')
  const [list, setList] = useState<MyDoctor[]>([])
  const [pick, setPick] = useState<MyDoctor | null>(null)
  const [reason, setReason] = useState('')
  const [ch, setCh] = useState({ phone: '', address: '', class: '', speciality: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => { myDoctors(q).then(setList).catch((x) => setErr((x as Error).message)) }, 250)
    return () => clearTimeout(t)
  }, [q])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!pick) return
    setErr(null)
    const changes = Object.fromEntries(Object.entries(ch).filter(([, v]) => v.trim() !== ''))
    if (kind === 'edit' && Object.keys(changes).length === 0) return setErr('Change at least one field')
    setBusy(true)
    try {
      await submitRequest({ kind, doctor_id: pick.doctor_id, reason, changes: kind === 'edit' ? changes : null })
      setSent(true)
      onSent()
    } catch (x) {
      setErr((x as Error).message)
    }
    setBusy(false)
  }

  if (sent) return <Done onAgain={() => { setSent(false); setPick(null); setReason(''); setCh({ phone: '', address: '', class: '', speciality: '' }) }} />
  if (!pick) {
    return (
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" aria-hidden />
          <Input className="h-10 pl-9" placeholder="Search doctor or account in your list…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {err && <div role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{err}</div>}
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
        <div className="text-xs text-muted-foreground">{[pick.account_name, pick.account_type, pick.speciality, pick.brick, pick.class && `Class ${pick.class}`].filter(Boolean).join(' · ')}</div>
        <button type="button" className="mt-1 text-xs text-primary underline" onClick={() => setPick(null)}>Choose another</button>
      </div>
      {kind === 'deactivate' ? (
        <Field label="Reason" required>
          <Input required value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. doctor travelled / clinic closed" />
        </Field>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Fill only what must change.</p>
          <Field label="New phone"><Input value={ch.phone} onChange={(e) => setCh({ ...ch, phone: e.target.value })} /></Field>
          <Field label="New address"><Input value={ch.address} onChange={(e) => setCh({ ...ch, address: e.target.value })} /></Field>
          <Field label="New class">
            <select className={selectCls} value={ch.class} onChange={(e) => setCh({ ...ch, class: e.target.value })}>
              <option value="">No change</option>
              {lookups.classes.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="New speciality">
            <select className={selectCls} value={ch.speciality} onChange={(e) => setCh({ ...ch, speciality: e.target.value })}>
              <option value="">No change</option>
              {lookups.specialities.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Notes"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        </>
      )}
      {err && <div role="alert" className={cn('rounded-control bg-danger-soft px-3 py-2 text-sm text-danger')}>{err}</div>}
      <Button type="submit" variant="primary" className="w-full" disabled={busy}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Send to manager
      </Button>
    </form>
  )
}
