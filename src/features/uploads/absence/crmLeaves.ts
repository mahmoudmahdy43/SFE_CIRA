import { invokeCrm } from '../visits/crmPull'
import { CRM_LINES, validRange } from '../visits/crmPlan'

interface Reply { results: { i: number; ok: boolean; html?: string; error?: string }[]; next: number | null }
export interface LeavesPullOutcome { files: File[]; failed: { label: string; error: string }[] }

/** One Vacations Report per line for the whole range (a month of one line is ~75 rows), returned as in-memory files for the raw leaves wizard. */
export async function pullLeavesFromCrm(lines: number[], from: string, to: string, onProgress: (p: { done: number; total: number; label: string }) => void, signal?: AbortSignal): Promise<LeavesPullOutcome> {
  const bad = validRange(from, to)
  if (bad) throw new Error(bad)
  const plan = CRM_LINES.filter((l) => lines.includes(l.line))
  const files: File[] = []
  const failed: { label: string; error: string }[] = []
  for (let k = 0; k < plan.length; k++) {
    if (signal?.aborted) throw new Error('Cancelled')
    const l = plan[k]
    onProgress({ done: k, total: plan.length, label: `Vacations ${l.label} ${from} → ${to}` })
    const reply = await invokeCrm<Reply>({ jobs: [{ kind: 'leaves', team: l.team, from, to }], start: 0 })
    const r = reply.results[0]
    if (r?.ok && r.html) files.push(new File([r.html], `leaves_c${l.line}_${from}_${to}.xls`, { type: 'text/html' }))
    else failed.push({ label: l.label, error: r?.error ?? 'empty answer' })
  }
  onProgress({ done: plan.length, total: plan.length, label: '' })
  return { files, failed }
}
