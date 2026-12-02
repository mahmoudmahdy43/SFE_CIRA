import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Download, KeyRound, Loader2, LogOut, UserCog } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { downloadXlsxTables } from '../lib/xlsxExport'
import { Button } from '../components/ui/button'
import { Card, Input } from '../components/ui/misc'
import { cn } from '../lib/utils'
import {
  changePin, codeSignIn, decide, exportRows, listRequests, markDone, portalLookups, portalMe,
  type Lookups, type PortalMe, type PortalRequest,
} from '../features/portal/api'
import { pinProblem } from '../features/portal/portalLogic'
import { AddForm, ChangeForm, Field } from '../features/portal/PortalForms'
import { DecisionActions, RequestCard } from '../features/portal/RequestList'
import { useAuth } from '../context/AuthContext'

function Shell({ me, children }: { me: PortalMe; children: React.ReactNode }) {
  const [pinOpen, setPinOpen] = useState(false)
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-10 border-b bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-4 py-3">
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">CIRA · List Updates</div>
            <div className="truncate text-xs text-muted-foreground">
              {me.name}{me.line ? ` · ${me.line}` : ''}{me.box ? ` · ${me.box}` : ''}
            </div>
          </div>
          <div className="flex gap-1">
            {me.role !== 'admin' && (
              <Button size="sm" onClick={() => setPinOpen((v) => !v)}><KeyRound className="h-4 w-4" aria-hidden /> PIN</Button>
            )}
            {me.role === 'admin' && (
              <Button size="sm" onClick={() => { window.location.hash = '#/' }}><UserCog className="h-4 w-4" aria-hidden /> Hub</Button>
            )}
            <Button size="sm" onClick={() => void supabase.auth.signOut()}><LogOut className="h-4 w-4" aria-hidden /> Log out</Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-4 px-4 py-5">
        {pinOpen && <ChangePin onDone={() => setPinOpen(false)} />}
        {children}
      </main>
    </div>
  )
}

function ChangePin({ onDone }: { onDone: () => void }) {
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const p = pinProblem(a)
    if (p) return setMsg({ ok: false, t: p })
    if (a !== b) return setMsg({ ok: false, t: 'The two PINs do not match' })
    const err = await changePin(a)
    if (err) return setMsg({ ok: false, t: err })
    setMsg({ ok: true, t: 'PIN changed' })
    setTimeout(onDone, 1200)
  }
  return (
    <Card className="p-4">
      <form onSubmit={submit} className="space-y-3">
        <div className="font-medium">Change PIN</div>
        <Field label="New PIN (4–12 digits)"><Input type="password" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} /></Field>
        <Field label="Repeat new PIN"><Input type="password" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value)} /></Field>
        {msg && <div className={cn('rounded-control px-3 py-2 text-sm', msg.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>{msg.t}</div>}
        <Button type="submit" variant="primary">Save PIN</Button>
      </form>
    </Card>
  )
}

function PortalLogin() {
  const [code, setCode] = useState('')
  const [pin, setPin] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(await codeSignIn(code, pin))
    setBusy(false)
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-sm space-y-4 p-6">
        <div>
          <h1 className="text-xl font-semibold">List Updates</h1>
          <p className="text-sm text-muted-foreground">Sign in with your employee code and PIN.</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Field label="Employee code"><Input required autoComplete="username" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} /></Field>
          <Field label="PIN"><Input required type="password" inputMode="numeric" autoComplete="current-password" value={pin} onChange={(e) => setPin(e.target.value)} /></Field>
          {err && <div role="alert" className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{err}</div>}
          <Button type="submit" variant="primary" className="w-full" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />} Sign in
          </Button>
        </form>
        <a href="#/login" className="block text-center text-xs text-muted-foreground underline">Staff sign-in (email)</a>
      </Card>
    </div>
  )
}

function Tabs<T extends string>({ items, value, onChange }: { items: [T, string][]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 overflow-x-auto rounded-control bg-muted p-1">
      {items.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onChange(k)}
          className={cn('flex-1 whitespace-nowrap rounded-control px-3 py-2 text-sm font-medium', value === k ? 'bg-card shadow-card' : 'text-muted-foreground')}>
          {l}
        </button>
      ))}
    </div>
  )
}

function useRequests(status: string | null) {
  const [rows, setRows] = useState<PortalRequest[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const reload = useCallback(() => {
    listRequests(status).then(setRows).catch((x) => setErr((x as Error).message))
  }, [status])
  useEffect(() => { reload() }, [reload])
  return { rows, err, reload }
}

function RepView({ me }: { me: PortalMe }) {
  const [tab, setTab] = useState<'add' | 'deactivate' | 'edit' | 'mine'>('add')
  const [lookups, setLookups] = useState<Lookups | null>(null)
  const { rows, reload } = useRequests(null)
  useEffect(() => { portalLookups().then(setLookups).catch(() => undefined) }, [])
  if (!me.box) return <Card className="p-6 text-sm">You are not assigned to a box yet. Contact SFE.</Card>
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[['add', 'New account'], ['deactivate', 'Deactivate'], ['edit', 'Edit'], ['mine', `My requests${rows ? ` (${rows.length})` : ''}`]]} />
      <Card className="p-4">
        {tab === 'mine' ? (
          <ul className="space-y-2">
            {(rows ?? []).map((r) => <RequestCard key={r.id} r={r} />)}
            {rows?.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">No requests yet</li>}
          </ul>
        ) : !lookups ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="Loading" />
        ) : tab === 'add' ? (
          <AddForm me={me} lookups={lookups} onSent={reload} />
        ) : (
          <ChangeForm key={tab} kind={tab} lookups={lookups} onSent={reload} />
        )}
      </Card>
    </>
  )
}

function ApprovalList({ canDecide, selectable }: { canDecide: boolean; selectable?: boolean }) {
  const [tab, setTab] = useState<'pending' | 'approved' | 'all'>(canDecide && !selectable ? 'pending' : 'pending')
  const { rows, err, reload } = useRequests(tab === 'all' ? null : tab)
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)

  const exportSelected = async () => {
    const ids = [...sel]
    if (ids.length === 0) return
    setBusy(true)
    try {
      const data = await exportRows(ids)
      const pick = (k: string) => data.filter((d) => d.kind === k)
      const sheets = [
        { name: 'Add', rows: pick('add').map((d) => ({
          Line: d.line, 'Line ID': d.crm_line_id, 'Rep code': d.rep_code, 'Rep name': d.rep_name,
          'Account type': d.account_type, 'Account type ID': d.crm_account_type_id,
          'Doctor name': d.doctor_name, 'Account name': d.account_name, Address: d.address, Phone: d.phone,
          Territory: d.territory, 'Territory ID': d.crm_territory_id, Brick: d.brick, 'Brick ID': d.crm_brick_id,
          Speciality: d.speciality, 'Speciality ID': d.crm_speciality_id, Class: d.class, Notes: d.notes })) },
        { name: 'Deactivate', rows: pick('deactivate').map((d) => ({
          Line: d.line, 'Rep code': d.rep_code, 'Rep name': d.rep_name, 'Account ID': d.account_id, 'Doctor ID': d.doctor_ext_id,
          'Doctor name': d.doctor_name, Reason: d.reason })) },
        { name: 'Edit', rows: pick('edit').map((d) => {
          const c = (d.changes ?? {}) as Record<string, string>
          return { Line: d.line, 'Rep code': d.rep_code, 'Rep name': d.rep_name, 'Account ID': d.account_id, 'Doctor ID': d.doctor_ext_id,
            'New phone': c.phone ?? null, 'New address': c.address ?? null, 'New class': c.class ?? null, 'New speciality': c.speciality ?? null,
            'Speciality ID': null, Notes: d.reason } }) },
      ].filter((s) => s.rows.length > 0)
      await downloadXlsxTables(`List_Updates_${new Date().toISOString().slice(0, 10)}.xlsx`, sheets as never)
      if (window.confirm('Mark these requests as entered on the CRM?')) {
        await markDone(ids)
        setSel(new Set())
        reload()
      }
    } catch (x) {
      window.alert((x as Error).message)
    }
    setBusy(false)
  }

  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[['pending', 'Waiting'], ['approved', selectable ? 'To enter' : 'Approved'], ['all', 'All']]} />
      {selectable && tab === 'approved' && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-muted-foreground">{sel.size} selected</span>
          <div className="flex gap-2">
            <Button onClick={() => setSel(new Set((rows ?? []).map((r) => r.id)))}>Select all</Button>
            <Button variant="primary" disabled={busy || sel.size === 0} onClick={() => void exportSelected()}>
              <Download className="h-4 w-4" aria-hidden /> Export Excel
            </Button>
          </div>
        </div>
      )}
      {err && <div className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{err}</div>}
      <ul className="space-y-2">
        {(rows ?? []).map((r) => (
          <RequestCard key={r.id} r={r} showRep
            selected={sel.has(r.id)}
            onSelect={selectable && r.status === 'approved' ? (v) => setSel((p) => { const n = new Set(p); if (v) n.add(r.id); else n.delete(r.id); return n }) : undefined}
            actions={canDecide && r.status === 'pending' ? (
              <DecisionActions onDecide={async (a, note) => { try { await decide(r.id, a, note); reload() } catch (x) { window.alert((x as Error).message) } }} />
            ) : undefined} />
        ))}
        {rows?.length === 0 && <li className="py-8 text-center text-sm text-muted-foreground">Nothing here</li>}
      </ul>
    </>
  )
}

export default function Portal() {
  const { session, loading } = useAuth()
  const [me, setMe] = useState<PortalMe | null | undefined>(undefined)
  const uid = session?.user.id
  useEffect(() => {
    if (!uid) { setMe(undefined); return }
    portalMe().then(setMe).catch(() => setMe(null))
  }, [uid])

  if (loading) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>
  if (!session) return <PortalLogin />
  if (me === undefined) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>
  if (me === null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <p>Your account has no portal access. Contact SFE.</p>
        <Button onClick={() => void supabase.auth.signOut()}>Log out</Button>
      </div>
    )
  }
  return (
    <Shell me={me}>
      {me.role === 'rep' && <RepView me={me} />}
      {me.role === 'dm' && <ApprovalList canDecide />}
      {me.role === 'admin' && <ApprovalList canDecide selectable />}
    </Shell>
  )
}
