import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Bell, Download, KeyRound, Loader2, LogOut, Plus, Send, Trash2, UserCog, Pencil } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { downloadXlsxTables } from '../lib/xlsxExport'
import { Button } from '../components/ui/button'
import { Card, Input } from '../components/ui/misc'
import { cn } from '../lib/utils'
import {
  changePin, codeSignIn, deleteItem, exportRows, listRequests, managerApproveRep, managerDecide, notificationsList,
  notificationsRead, portalLookups, portalMe, sfeDecide, submitBatch, type ExportRow, type Lookups, type Notification, type PortalMe, type PortalRequest,
} from '../features/portal/api'
import { ACCOUNT_TYPES, GROUP_TYPES, KIND_LABEL, STATUS_LABEL, pinProblem } from '../features/portal/portalLogic'
import { DoctorActionForm, Field, GroupForm, ItemForm, Modal } from '../features/portal/PortalForms'
import { Accordion, ItemCard, ManagerActions, RequestTable, StatusCounts } from '../features/portal/RequestList'
import { useAuth } from '../context/AuthContext'

const fail = (x: unknown) => window.alert((x as Error).message)

function NotificationBell() {
  const [rows, setRows] = useState<Notification[]>([])
  const [open, setOpen] = useState(false)
  const load = useCallback(() => { notificationsList().then(setRows).catch(() => undefined) }, [])
  useEffect(() => { load(); const t = setInterval(load, 60000); return () => clearInterval(t) }, [load])
  const unread = rows.filter((r) => !r.is_read).length
  const toggle = () => {
    setOpen((v) => !v)
    if (!open && unread) void notificationsRead().then(() => setTimeout(load, 1500))
  }
  return (
    <div className="relative">
      <Button size="sm" onClick={toggle} aria-label="Notifications">
        <Bell className="h-4 w-4" aria-hidden />
        {unread > 0 && <span className="rounded-full bg-danger px-1.5 text-[10px] font-semibold text-white">{unread}</span>}
      </Button>
      {open && (
        <div className="absolute right-0 top-10 z-30 max-h-96 w-80 max-w-[85vw] overflow-y-auto rounded-card border bg-card shadow-xl">
          {rows.length === 0 && <div className="p-4 text-center text-sm text-muted-foreground">No notifications</div>}
          {rows.map((n) => (
            <div key={n.id} className={cn('border-b px-3 py-2 text-sm last:border-0', !n.is_read && 'bg-accent/50')}>
              <div>{n.message}</div>
              <div className="text-xs text-muted-foreground">{new Date(n.created_at).toLocaleString()}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ChangePin({ onDone }: { onDone: () => void }) {
  const [cur, setCur] = useState('')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const p = pinProblem(a)
    if (p) return setMsg({ ok: false, t: p })
    if (a !== b) return setMsg({ ok: false, t: 'The two PINs do not match' })
    const err = await changePin(cur, a)
    if (err) return setMsg({ ok: false, t: err })
    setMsg({ ok: true, t: 'PIN changed' })
    setTimeout(onDone, 1200)
  }
  return (
    <Card className="p-4">
      <form onSubmit={submit} className="space-y-3">
        <div className="font-medium">Change PIN</div>
        <Field label="Current PIN"><Input type="password" inputMode="numeric" value={cur} onChange={(e) => setCur(e.target.value)} /></Field>
        <Field label="New PIN (4–12 digits)"><Input type="password" inputMode="numeric" value={a} onChange={(e) => setA(e.target.value)} /></Field>
        <Field label="Repeat new PIN"><Input type="password" inputMode="numeric" value={b} onChange={(e) => setB(e.target.value)} /></Field>
        {msg && <div className={cn('rounded-control px-3 py-2 text-sm', msg.ok ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger')}>{msg.t}</div>}
        <Button type="submit" variant="primary">Save PIN</Button>
      </form>
    </Card>
  )
}

function Shell({ me, children, wide }: { me: PortalMe; children: React.ReactNode; wide?: boolean }) {
  const [pinOpen, setPinOpen] = useState(false)
  return (
    <div className="min-h-screen bg-muted/30">
      <header className="sticky top-0 z-20 border-b bg-card">
        <div className={cn('mx-auto flex items-center justify-between gap-2 px-4 py-3', wide ? 'max-w-6xl' : 'max-w-3xl')}>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">CIRA · List Updates</div>
            <div className="truncate text-xs text-muted-foreground">{me.name}{me.line ? ` · ${me.line}` : ''}{me.box ? ` · ${me.box}` : ''}</div>
          </div>
          <div className="flex gap-1">
            <NotificationBell />
            {me.role !== 'admin' && <Button size="sm" onClick={() => setPinOpen((v) => !v)}><KeyRound className="h-4 w-4" aria-hidden /> PIN</Button>}
            {me.role === 'admin' && <Button size="sm" onClick={() => { window.location.hash = '#/' }}><UserCog className="h-4 w-4" aria-hidden /> Hub</Button>}
            <Button size="sm" onClick={() => void supabase.auth.signOut()} aria-label="Log out"><LogOut className="h-4 w-4" aria-hidden /></Button>
          </div>
        </div>
      </header>
      <main className={cn('mx-auto space-y-4 px-4 py-5', wide ? 'max-w-6xl' : 'max-w-3xl')}>
        {pinOpen && <ChangePin onDone={() => setPinOpen(false)} />}
        {children}
      </main>
    </div>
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
        <a href="#/login" className="block text-center text-xs text-muted-foreground underline">SFE Team sign-in (email)</a>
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

function useRequests() {
  const [rows, setRows] = useState<PortalRequest[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const reload = useCallback(() => { listRequests().then(setRows).catch((x) => setErr((x as Error).message)) }, [])
  useEffect(() => { reload() }, [reload])
  return { rows, err, reload }
}

/* ---------------------------------- REP ---------------------------------- */

function RepView({ me }: { me: PortalMe }) {
  const [tab, setTab] = useState<'accounts' | 'doctors' | 'mine'>('accounts')
  const [type, setType] = useState(ACCOUNT_TYPES[0])
  const [lookups, setLookups] = useState<Lookups | null>(null)
  const { rows, reload } = useRequests()
  const [modal, setModal] = useState<null | { kind: 'add' | 'deactivate' | 'edit'; item?: PortalRequest; type?: string }>(null)
  useEffect(() => { portalLookups().then(setLookups).catch(() => undefined) }, [])

  const all = useMemo(() => rows ?? [], [rows])
  const sendable = all.filter((r) => r.status === 'draft' || (r.status === 'edit_requested' && r.updated_at > (r.decided_at ?? '')))
  const submitAll = async () => {
    if (!window.confirm(`Send ${sendable.length} item(s) for review?`)) return
    try { await submitBatch(); reload() } catch (x) { fail(x) }
  }
  const del = async (r: PortalRequest) => {
    if (!window.confirm('Delete this item?')) return
    try { await deleteItem(r.id); reload() } catch (x) { fail(x) }
  }
  const itemActions = (r: PortalRequest) => (r.status === 'draft' || r.status === 'edit_requested') ? (
    <>
      <Button size="sm" onClick={() => setModal({ kind: r.kind, item: r, type: r.account_type ?? undefined })}><Pencil className="h-3.5 w-3.5" aria-hidden /> Edit</Button>
      <Button size="sm" onClick={() => void del(r)}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete</Button>
    </>
  ) : undefined

  const groups = useMemo(() => {
    const m = new Map<string, PortalRequest[]>()
    for (const r of all) {
      const k = r.status === 'draft' ? 'Drafts (not sent yet)' : r.month ? new Date(r.month + 'T00:00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : 'Sent'
      m.set(k, [...(m.get(k) ?? []), r])
    }
    return [...m.entries()]
  }, [all])

  if (!me.box) return <Card className="p-6 text-sm">You are not assigned to a box yet. Contact SFE Team.</Card>
  const typeItems = all.filter((r) => r.kind === 'add' && r.account_type === type)
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[['accounts', 'Accounts'], ['doctors', 'Existing doctors'], ['mine', `My requests${rows ? ` (${all.length})` : ''}`]]} />
      {sendable.length > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-card border border-primary/40 bg-accent/40 px-3 py-2">
          <span className="text-sm">{sendable.length} item(s) ready to send{me.manager ? ` to ${me.manager}` : ' to SFE Team'}</span>
          <Button variant="primary" size="sm" onClick={() => void submitAll()}><Send className="h-3.5 w-3.5" aria-hidden /> Submit all</Button>
        </div>
      )}
      {!lookups ? <Loader2 className="mx-auto h-5 w-5 animate-spin" aria-label="Loading" /> : tab === 'accounts' ? (
        <>
          <div className="flex gap-1 overflow-x-auto pb-1">
            {ACCOUNT_TYPES.map((t) => (
              <button key={t} type="button" onClick={() => setType(t)}
                className={cn('whitespace-nowrap rounded-full border px-3 py-1.5 text-sm', type === t ? 'border-primary bg-primary text-primary-foreground' : 'bg-card')}>
                {t} <span className="opacity-70">{all.filter((r) => r.kind === 'add' && r.account_type === t).length}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={() => setModal({ kind: 'add', type })}
              className="flex min-h-24 flex-col items-center justify-center gap-1 rounded-card border-2 border-dashed text-muted-foreground hover:border-primary hover:text-primary">
              <Plus className="h-7 w-7" aria-hidden /><span className="text-sm font-medium">Add {type}</span>
            </button>
            {typeItems.map((r) => <ItemCard key={r.id} r={r} compact actions={itemActions(r)} />)}
          </div>
        </>
      ) : tab === 'doctors' ? (
        <Card className="space-y-3 p-4">
          <p className="text-sm text-muted-foreground">Pick a doctor from your own list.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => setModal({ kind: 'deactivate' })}>Deactivate a doctor</Button>
            <Button onClick={() => setModal({ kind: 'edit' })}>Edit a doctor's data</Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-4">
          {groups.map(([g, list]) => (
            <section key={g} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">{g}</h3><StatusCounts rows={list} /></div>
              <ul className="space-y-2">{list.map((r) => <ItemCard key={r.id} r={r} actions={itemActions(r)} />)}</ul>
            </section>
          ))}
          {all.length === 0 && <Card className="p-6 text-center text-sm text-muted-foreground">No requests yet</Card>}
        </div>
      )}
      {modal && lookups && (
        <Modal title={`${modal.item ? 'Edit' : 'New'} · ${modal.kind === 'add' ? (modal.type ?? '') : KIND_LABEL[modal.kind]}`} onClose={() => setModal(null)}>
          {modal.kind === 'add'
            ? (GROUP_TYPES.includes(modal.type ?? type)
              ? <GroupForm me={me} lookups={lookups} accountType={modal.type ?? type} item={modal.item} onSaved={reload} onClose={() => setModal(null)} />
              : <ItemForm me={me} lookups={lookups} accountType={modal.type ?? type} item={modal.item} onSaved={reload} onClose={() => setModal(null)} />)
            : <DoctorActionForm kind={modal.kind} me={me} lookups={lookups} item={modal.item} onSaved={reload} onClose={() => setModal(null)} />}
        </Modal>
      )}
    </>
  )
}

/* -------------------------------- MANAGER -------------------------------- */

function ManagerView() {
  const { rows, err, reload } = useRequests()
  const [tab, setTab] = useState<'review' | 'history'>('review')
  const [sel, setSel] = useState<Set<number>>(new Set())
  const all = useMemo(() => rows ?? [], [rows])
  const pending = useMemo(() => all.filter((r) => r.status === 'under_manager'), [all])
  /** rep -> request type (Clinics, Hospitals, Deactivate …) -> rows */
  const byRep = useMemo(() => {
    const m = new Map<number, Map<string, PortalRequest[]>>()
    for (const r of pending) {
      const t = m.get(r.rep_id) ?? new Map<string, PortalRequest[]>()
      const c = category(r)
      t.set(c, [...(t.get(c) ?? []), r])
      m.set(r.rep_id, t)
    }
    return [...m.entries()]
  }, [pending])
  const toggle = (ids: number[], on: boolean) => setSel((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n })
  const picked = [...sel].filter((i) => pending.some((r) => r.id === i))
  const bulk = async (a: 'approve' | 'reject' | 'edit', reason: string) => {
    try { for (const id of picked) await managerDecide(id, a, reason); setSel(new Set()); reload() } catch (x) { fail(x); reload() }
  }
  const repRows = (id: number) => pending.filter((r) => r.rep_id === id)
  return (
    <>
      <Tabs value={tab} onChange={setTab} items={[['review', `To review (${pending.length})`], ['history', 'History']]} />
      {err && <div className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{err}</div>}
      {tab === 'review' ? (
        <div className="space-y-2">
          {picked.length > 0 && (
            <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-card border border-primary bg-card px-3 py-2 shadow-lg">
              <span className="text-sm font-medium">{picked.length} selected</span>
              <ManagerActions onDecide={bulk} />
              <Button size="sm" onClick={() => setSel(new Set())}>Clear</Button>
            </div>
          )}
          {byRep.map(([repId, types]) => {
            const list = repRows(repId)
            return (
              <Accordion key={repId} title={`${list[0].rep_name} (${list[0].rep_code})`} sub={`${list.length} item(s) waiting · ${list[0].box ?? ''}`} defaultOpen={byRep.length === 1}
                right={<Button size="sm" variant="primary" onClick={async () => { if (window.confirm(`Approve all ${list.length} items of ${list[0].rep_name}?`)) { try { await managerApproveRep(repId); setSel(new Set()); reload() } catch (x) { fail(x) } } }}>Approve all</Button>}>
                <div className="space-y-2">
                  {[...types.entries()].map(([cat, rs]) => (
                    <Accordion key={cat} title={cat} sub={`${rs.length} item(s)`}
                      right={<Button size="sm" onClick={() => toggle(rs.map((r) => r.id), !rs.every((r) => sel.has(r.id)))}>Select all</Button>}>
                      <RequestTable rows={rs} selected={sel} onToggle={toggle} canSelect={() => true} />
                    </Accordion>
                  ))}
                </div>
              </Accordion>
            )
          })}
          {pending.length === 0 && <Card className="p-8 text-center text-sm text-muted-foreground">Nothing waiting for your review</Card>}
        </div>
      ) : (
        <>
          <StatusCounts rows={all.filter((r) => r.status !== 'under_manager')} />
          <ul className="space-y-2">{all.filter((r) => r.status !== 'under_manager').map((r) => <ItemCard key={r.id} r={r} showRep />)}</ul>
        </>
      )}
    </>
  )
}

/* ---------------------------------- SFE ---------------------------------- */

const category = (r: PortalRequest) => (r.kind === 'add' ? (r.account_type ?? 'New account') : KIND_LABEL[r.kind])

/** Same columns, same order as the CRM templates (Addition_Template.xls / Deactivation_Pulpo_Template.xls). */
function exportSheets(data: ExportRow[]) {
  const sheets: { name: string; rows: Record<string, string | number | null>[] }[] = []
  const put = (name: string, row: Record<string, string | number | null>) => {
    const n = name.slice(0, 31)
    let s = sheets.find((x) => x.name === n)
    if (!s) { s = { name: n, rows: [] }; sheets.push(s) }
    s.rows.push(row)
  }
  const v = (x: unknown) => (x ?? null) as string | number | null
  for (const d of data) {
    if (d.kind === 'add') {
      const phone = String(d.phone ?? '')
      put(`Add ${d.account_type} ${d.line}`, {
        Name: v(d.account_name) ?? v(d.doctor_name), Address: v(d.address), Phone: v(d.phone), Fax: null, Mobile: /^01/.test(phone) ? phone : null,
        Notes: v(d.notes), Territory: v(d.territory), 'Ter. ID': v(d.crm_territory_id), Brick: v(d.brick), 'Brick ID': v(d.crm_brick_id),
        'Doctor Name': v(d.doctor_name), Specialty: v(d.speciality), 'Specialty ID': v(d.crm_speciality_id), Tel: null, Email: null, '': null,
        Class: v(d.class), 'Class ID': v(d.crm_class_id) })
    } else if (d.kind === 'deactivate') {
      put(`Deactivate ${d.line}`, {
        Line: v(d.line), 'Line ID': v(d.crm_line_id), 'Account Name': v(d.current_account), 'Account ID': v(d.account_id),
        'Doctor Name': v(d.current_doctor), 'Doctor ID': v(d.doctor_ext_id), 'Account Type': v(d.current_account_type), 'Acc Type ID': v(d.crm_current_acc_type_id) })
    } else {
      const c = (d.changes ?? {}) as Record<string, { old: string | null; new: string }>
      put(`Edit ${d.line}`, { Line: v(d.line), 'Line ID': v(d.crm_line_id), 'Account Name': v(d.current_account), 'Account ID': v(d.account_id),
        'Doctor Name': v(d.current_doctor), 'Doctor ID': v(d.doctor_ext_id), 'New name': c.doctor_name?.new ?? null, 'New phone': c.phone?.new ?? null,
        'New address': c.address?.new ?? null, 'New speciality': c.speciality?.new ?? null, 'New class': c.class?.new ?? null,
        'New territory': c.territory?.new ?? null, 'New brick': c.brick?.new ?? null, Notes: v(d.notes) })
    }
  }
  return sheets
}

function SfeView() {
  const { rows, err, reload } = useRequests()
  const [status, setStatus] = useState('actionable')
  const [line, setLine] = useState('')
  const [month, setMonth] = useState('')
  const [sel, setSel] = useState<Set<number>>(new Set())
  const [busy, setBusy] = useState(false)
  const all = useMemo(() => rows ?? [], [rows])
  const lines = [...new Set(all.map((r) => r.line).filter(Boolean))] as string[]
  const months = [...new Set(all.map((r) => r.month).filter(Boolean))] as string[]
  const filtered = all.filter((r) =>
    (status === 'actionable' ? ['under_sfe', 'in_progress'].includes(r.status) : status === 'all' || r.status === status) &&
    (!line || r.line === line) && (!month || r.month === month))

  const tree = useMemo(() => {
    const t = new Map<string, Map<string, PortalRequest[]>>()
    for (const r of filtered) {
      const c = category(r); const l = r.line ?? '—'
      if (!t.has(c)) t.set(c, new Map())
      const cm = t.get(c)!
      cm.set(l, [...(cm.get(l) ?? []), r])
    }
    for (const cm of t.values()) for (const [l, v] of cm) cm.set(l, v.sort((x, y) => (x.manager_name ?? '').localeCompare(y.manager_name ?? '') || x.rep_name.localeCompare(y.rep_name) || x.id - y.id))
    return t
  }, [filtered])

  const toggle = (ids: number[], on: boolean) => setSel((p) => { const n = new Set(p); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n })
  const ids = [...sel].filter((i) => all.find((r) => r.id === i && ['under_sfe', 'in_progress'].includes(r.status)))
  const act = async (a: 'progress' | 'complete' | 'reject') => {
    if (!ids.length) return
    let reason = ''
    if (a === 'reject') { reason = window.prompt('Reason for rejecting (final):') ?? ''; if (!reason.trim()) return }
    setBusy(true)
    try { await sfeDecide(ids, a, reason); setSel(new Set()); reload() } catch (x) { fail(x) }
    setBusy(false)
  }
  const exportIds = async (list: number[], name: string) => {
    if (!list.length) return
    setBusy(true)
    try {
      const sheets = exportSheets(await exportRows(list))
      await downloadXlsxTables(`${name}_${new Date().toISOString().slice(0, 10)}.xlsx`, sheets as never)
    } catch (x) { fail(x) }
    setBusy(false)
  }
  const exportSel = () => exportIds(ids, 'List_Updates')
  const sel_ = 'h-9 rounded-control border bg-card px-2 text-sm'

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <select className={sel_} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="actionable">To process</option><option value="all">All statuses</option>
          {Object.entries(STATUS_LABEL).filter(([k]) => k !== 'draft').map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className={sel_} value={line} onChange={(e) => setLine(e.target.value)}><option value="">All lines</option>{lines.map((l) => <option key={l}>{l}</option>)}</select>
        <select className={sel_} value={month} onChange={(e) => setMonth(e.target.value)}><option value="">All months</option>{months.map((m) => <option key={m} value={m}>{m.slice(0, 7)}</option>)}</select>
        <span className="ml-auto text-sm text-muted-foreground">{filtered.length} item(s)</span>
      </div>
      <StatusCounts rows={filtered} />
      {sel.size > 0 && (
        <div className="sticky top-16 z-10 flex flex-wrap items-center gap-2 rounded-card border border-primary bg-card px-3 py-2 shadow-lg">
          <span className="text-sm font-medium">{ids.length} selected</span>
          <Button size="sm" disabled={busy} onClick={() => void act('progress')}>In Progress</Button>
          <Button size="sm" variant="primary" disabled={busy} onClick={() => void act('complete')}>Mark Completed</Button>
          <Button size="sm" disabled={busy} onClick={() => void act('reject')}>Reject…</Button>
          <Button size="sm" disabled={busy} onClick={() => void exportSel()}><Download className="h-3.5 w-3.5" aria-hidden /> Export Excel</Button>
          <Button size="sm" onClick={() => setSel(new Set())}>Clear</Button>
        </div>
      )}
      {err && <div className="rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{err}</div>}
      <div className="space-y-2">
        {[...tree.entries()].map(([cat, lm]) => {
          const catRows = [...lm.values()].flat()
          return (
            <Accordion key={cat} title={cat} sub={`${catRows.length} item(s)`} defaultOpen right={<span className="hidden sm:block"><StatusCounts rows={catRows} /></span>}>
              <div className="space-y-2">
                {[...lm.entries()].map(([ln, list]) => {
                  const open_ = list.filter((r) => ['under_sfe', 'in_progress'].includes(r.status)).map((r) => r.id)
                  return (
                    <Accordion key={ln} title={ln} sub={`${list.length} item(s)`}
                      right={
                        <span className="flex items-center gap-1">
                          {open_.length > 0 && <Button size="sm" onClick={() => toggle(open_, !open_.every((i) => sel.has(i)))}>Select all</Button>}
                          <Button size="sm" disabled={busy} onClick={() => void exportIds(list.map((r) => r.id), `${cat.replace(/\W+/g, '_')}_${ln.replace(/\W+/g, '_')}`)}>
                            <Download className="h-3.5 w-3.5" aria-hidden /> Download
                          </Button>
                        </span>
                      }>
                      <RequestTable rows={list} showManager showRep showStatus selected={sel} onToggle={toggle}
                        canSelect={(r) => ['under_sfe', 'in_progress'].includes(r.status)} />
                    </Accordion>
                  )
                })}
              </div>
            </Accordion>
          )
        })}
        {tree.size === 0 && <Card className="p-8 text-center text-sm text-muted-foreground">Nothing here</Card>}
      </div>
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

  const spin = <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>
  if (loading) return spin
  if (!session) return <PortalLogin />
  if (me === undefined) return spin
  if (me === null) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
        <p>Your account has no portal access. Contact SFE Team.</p>
        <Button onClick={() => void supabase.auth.signOut()}>Log out</Button>
      </div>
    )
  }
  return (
    <Shell me={me} wide={me.role === 'admin'}>
      {me.role === 'rep' && <RepView me={me} />}
      {me.role === 'dm' && <ManagerView />}
      {me.role === 'admin' && <SfeView />}
    </Shell>
  )
}
