import { invokeCrm } from '../visits/crmPull'
import { CRM_LINES } from '../visits/crmPlan'
import { monthStart, salesFileName, salesHasRows } from './salesPullPlan'

interface Reply { results: { i: number; ok: boolean; html?: string; error?: string }[]; next: number | null }
export interface SalesPullOutcome { files: File[]; failed: { label: string; error: string }[] }

/** One Sales Analysis report per line for the month (all products, Units + Values, by Territory), returned as in-memory files for the Sales wizard. */
export async function pullSalesFromCrm(lines: number[], month: string, onProgress: (p: { done: number; total: number; label: string }) => void, signal?: AbortSignal): Promise<SalesPullOutcome> {
  const from = monthStart(month)
  if (!from) throw new Error('Pick a month.')
  const plan = CRM_LINES.filter((l) => lines.includes(l.line))
  const files: File[] = []
  const failed: { label: string; error: string }[] = []
  for (let k = 0; k < plan.length; k++) {
    if (signal?.aborted) throw new Error('Cancelled')
    const l = plan[k]
    onProgress({ done: k, total: plan.length, label: `Sales ${l.label} ${month}` })
    const reply = await invokeCrm<Reply>({ jobs: [{ kind: 'sales', team: l.team, from, to: from }], start: 0 })
    const r = reply.results[0]
    if (!r?.ok || !r.html) failed.push({ label: l.label, error: r?.error ?? 'empty answer' })
    else if (!salesHasRows(r.html)) failed.push({ label: l.label, error: `The CRM has no sales rows for ${month} yet.` })
    else files.push(new File([r.html], salesFileName(month, l.line), { type: 'text/html' }))
  }
  onProgress({ done: plan.length, total: plan.length, label: '' })
  return { files, failed }
}
