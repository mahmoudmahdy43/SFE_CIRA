import { useState, type ReactNode } from 'react'
import { Badge } from '../../components/ui/misc'
import { Input } from '../../components/ui/misc'
import { Button } from '../../components/ui/button'
import { cn } from '../../lib/utils'
import type { PortalRequest } from './api'
import { KIND_LABEL, STATUS_LABEL } from './portalLogic'

const TONE: Record<string, 'warning' | 'success' | 'danger' | 'neutral'> = { pending: 'warning', approved: 'success', rejected: 'danger', done: 'neutral' }

function summary(r: PortalRequest): string {
  if (r.kind === 'add') return [r.account_type, r.speciality && `${r.speciality}`, r.class && `Class ${r.class}`, r.territory, r.brick].filter(Boolean).join(' · ')
  if (r.kind === 'deactivate') return `Reason: ${r.reason ?? '-'}`
  const c = Object.entries(r.changes ?? {}).map(([k, v]) => `${k}: ${v}`).join(' · ')
  return c || '-'
}

export function RequestCard({ r, showRep, actions, selected, onSelect }: {
  r: PortalRequest; showRep?: boolean; actions?: ReactNode; selected?: boolean; onSelect?: (v: boolean) => void
}) {
  return (
    <li className={cn('space-y-1.5 rounded-card border bg-card p-3', selected && 'border-primary')}>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          {onSelect && <input type="checkbox" className="mt-1 h-4 w-4" checked={!!selected} onChange={(e) => onSelect(e.target.checked)} aria-label="Select" />}
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold">{r.kind === 'add' ? r.doctor_name : r.current_doctor}</div>
            <div className="text-xs text-muted-foreground">
              {KIND_LABEL[r.kind]} · {new Date(r.created_at).toLocaleDateString()}
              {showRep && ` · ${r.rep_name} (${r.rep_code}) · ${r.line ?? ''} ${r.box ?? ''}`}
            </div>
          </div>
        </div>
        <Badge tone={TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
      </div>
      <div className="text-xs text-muted-foreground">{summary(r)}</div>
      {r.kind === 'add' && <div className="text-xs text-muted-foreground">{[r.address, r.phone].filter(Boolean).join(' · ')}</div>}
      {r.notes && <div className="text-xs">Note: {r.notes}</div>}
      {r.decision_note && <div className="text-xs text-danger">Manager: {r.decision_note}</div>}
      {actions}
    </li>
  )
}

export function DecisionActions({ onDecide }: { onDecide: (approve: boolean, note: string) => Promise<void> }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async (a: boolean) => {
    if (!a && note.trim() === '') return window.alert('Write the reason for rejecting')
    setBusy(true)
    try { await onDecide(a, note) } finally { setBusy(false) }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1">
      <Input className="h-9 min-w-0 flex-1" placeholder="Note (required to reject)" value={note} onChange={(e) => setNote(e.target.value)} />
      <Button variant="primary" disabled={busy} onClick={() => void go(true)}>Approve</Button>
      <Button disabled={busy} onClick={() => void go(false)}>Reject</Button>
    </div>
  )
}
