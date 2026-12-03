import { useState, type ReactNode } from 'react'
import { ChevronDown, History } from 'lucide-react'
import { Badge, Input } from '../../components/ui/misc'
import { Button } from '../../components/ui/button'
import { cn } from '../../lib/utils'
import { statusHistory, type HistoryRow, type PortalRequest } from './api'
import { KIND_LABEL, STATUS_LABEL, STATUS_TONE, countByStatus } from './portalLogic'

export function StatusBadge({ s }: { s: PortalRequest['status'] }) {
  return <Badge tone={STATUS_TONE[s]}>{STATUS_LABEL[s]}</Badge>
}

/** One chip per status — never a single rolled-up label. */
export function StatusCounts({ rows }: { rows: { status: string }[] }) {
  const c = countByStatus(rows)
  const keys = Object.keys(STATUS_LABEL).filter((k) => c[k])
  if (!keys.length) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {keys.map((k) => (
        <Badge key={k} tone={STATUS_TONE[k as keyof typeof STATUS_TONE]}>{STATUS_LABEL[k as keyof typeof STATUS_LABEL]}: {c[k]}</Badge>
      ))}
    </div>
  )
}

export function itemTitle(r: PortalRequest): string {
  if (r.kind === 'add') return r.doctor_name || r.account_name || '—'
  return r.current_doctor ?? '—'
}

function Diff({ r }: { r: PortalRequest }) {
  const rows = Object.entries(r.changes ?? {})
  if (!rows.length) return null
  return (
    <ul className="space-y-0.5 text-xs">
      {rows.map(([k, v]) => (
        <li key={k}><span className="font-medium capitalize">{k.replace('_', ' ')}:</span> <span className="text-muted-foreground line-through">{v.old ?? '—'}</span> → <span className="text-success">{v.new}</span></li>
      ))}
    </ul>
  )
}

export function ItemCard({ r, showRep, actions, selected, onSelect, compact }: {
  r: PortalRequest; showRep?: boolean; actions?: ReactNode; selected?: boolean; onSelect?: (v: boolean) => void; compact?: boolean
}) {
  const [hist, setHist] = useState<HistoryRow[] | null>(null)
  const toggleHist = async () => setHist(hist ? null : await statusHistory(r.id).catch(() => []))
  const meta = r.kind === 'add'
    ? [r.account_type, r.account_name && r.account_name !== r.doctor_name ? r.account_name : null, r.department, r.speciality, r.class && `Class ${r.class}`, r.territory, r.brick].filter(Boolean).join(' · ')
    : r.kind === 'deactivate' ? `Reason: ${r.reason ?? '—'}` : ''
  return (
    <li className={cn('space-y-1.5 rounded-card border bg-card p-3', selected && 'border-primary')}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          {onSelect && <input type="checkbox" className="mt-1 h-4 w-4" checked={!!selected} onChange={(e) => onSelect(e.target.checked)} aria-label="Select" />}
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{itemTitle(r)}</div>
            <div className="text-xs text-muted-foreground">
              {KIND_LABEL[r.kind]}{showRep && ` · ${r.rep_name} (${r.rep_code})`}{!compact && ` · ${new Date(r.updated_at).toLocaleDateString()}`}
            </div>
          </div>
        </div>
        <StatusBadge s={r.status} />
      </div>
      {meta && <div className="text-xs text-muted-foreground">{meta}</div>}
      {r.kind === 'add' && <div className="text-xs text-muted-foreground">{[r.address, r.phone].filter(Boolean).join(' · ')}</div>}
      <Diff r={r} />
      {r.notes && <div className="text-xs">Note: {r.notes}</div>}
      {r.status === 'edit_requested' && r.decision_note && <div className="rounded-control bg-accent px-2 py-1 text-xs">Manager asked: {r.decision_note}</div>}
      {r.status === 'rejected' && (r.sfe_note || r.decision_note) && <div className="text-xs text-danger">Reason: {r.sfe_note ?? r.decision_note}</div>}
      <div className="flex flex-wrap items-center gap-2 pt-0.5">
        {actions}
        <button type="button" onClick={() => void toggleHist()} className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <History className="h-3.5 w-3.5" aria-hidden /> History
        </button>
      </div>
      {hist && (
        <ol className="space-y-0.5 border-t pt-1.5 text-xs text-muted-foreground">
          {hist.map((h, i) => (
            <li key={i}>{new Date(h.created_at).toLocaleString()} · {h.by_name ?? '—'} · {h.from_status ? `${STATUS_LABEL[h.from_status as keyof typeof STATUS_LABEL] ?? h.from_status} → ` : ''}{STATUS_LABEL[h.to_status as keyof typeof STATUS_LABEL] ?? h.to_status}{h.reason ? ` · "${h.reason}"` : ''}</li>
          ))}
        </ol>
      )}
    </li>
  )
}

/** Approve / Reject / Request edit — reason required for the last two. */
export function ManagerActions({ onDecide }: { onDecide: (a: 'approve' | 'reject' | 'edit', reason: string) => Promise<void> }) {
  const [mode, setMode] = useState<'reject' | 'edit' | null>(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async (a: 'approve' | 'reject' | 'edit') => {
    setBusy(true)
    try { await onDecide(a, reason); setMode(null); setReason('') } finally { setBusy(false) }
  }
  if (mode) {
    return (
      <div className="flex w-full flex-wrap items-center gap-2">
        <Input autoFocus className="h-9 min-w-0 flex-1" placeholder={mode === 'reject' ? 'Reason for rejecting (final)' : 'What should the rep change?'} value={reason} onChange={(e) => setReason(e.target.value)} />
        <Button variant="primary" disabled={busy || reason.trim() === ''} onClick={() => void go(mode)}>{mode === 'reject' ? 'Reject' : 'Send back'}</Button>
        <Button onClick={() => setMode(null)}>Cancel</Button>
      </div>
    )
  }
  return (
    <>
      <Button variant="primary" size="sm" disabled={busy} onClick={() => void go('approve')}>Approve</Button>
      <Button size="sm" onClick={() => setMode('edit')}>Request edit</Button>
      <Button size="sm" onClick={() => setMode('reject')}>Reject</Button>
    </>
  )
}

export function Accordion({ title, sub, right, defaultOpen, children }: { title: string; sub?: string; right?: ReactNode; defaultOpen?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(!!defaultOpen)
  return (
    <div className="rounded-card border bg-card">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <button type="button" onClick={() => setOpen((v) => !v)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronDown className={cn('h-4 w-4 shrink-0 transition-transform', open && 'rotate-180')} aria-hidden />
          <span className="min-w-0"><span className="block truncate text-sm font-semibold">{title}</span>{sub && <span className="block truncate text-xs text-muted-foreground">{sub}</span>}</span>
        </button>
        {right}
      </div>
      {open && <div className="border-t p-3">{children}</div>}
    </div>
  )
}
