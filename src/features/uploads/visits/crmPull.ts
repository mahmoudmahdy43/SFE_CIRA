import { supabase } from '../../../lib/supabase'
import { buildJobs, fileNameFor, type CrmJob } from './crmPlan'

/** At most this many jobs per Edge Function call (it logs in once per call). */
const PER_CALL = 8

interface PullResult { i: number; ok: boolean; html?: string; bytes?: number; seconds?: number; error?: string }
interface PullReply { results: PullResult[]; next: number | null }

export interface PullProgress { done: number; total: number; label: string }
export interface PullOutcome { files: File[]; failed: { label: string; error: string }[] }

/** One call to the crm-pull Edge Function; the function's own error text is shown instead of the generic one. */
export async function invokeCrm<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('crm-pull', { body })
  if (error) {
    let msg = error.message
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      try { const j = await ctx.json() as { error?: string }; if (j?.error) msg = j.error } catch { /* keep the generic message */ }
    }
    throw new Error(msg)
  }
  return data as T
}

const callPull = (jobs: CrmJob[], start: number) => invokeCrm<PullReply>({ jobs, start })

/** Pulls the reports one batch at a time (the CRM allows one request at a time per session) and returns them as in-memory files for the wizard. */
export async function pullFromCrm(lines: number[], from: string, to: string, withGps: boolean, onProgress: (p: PullProgress) => void, signal?: AbortSignal, gpsOnly = false): Promise<PullOutcome> {
  const plan = buildJobs(lines, from, to, withGps, gpsOnly)
  const files: File[] = []
  const failed: { label: string; error: string }[] = []
  const labelOf = (k: number) => `${plan[k].job.kind === 'gps' ? 'GPS' : 'Visits'} CIRA ${plan[k].line} ${plan[k].job.from} → ${plan[k].job.to}`
  for (let base = 0; base < plan.length; base += PER_CALL) {
    const batch = plan.slice(base, base + PER_CALL)
    let start = 0
    while (start < batch.length) {
      if (signal?.aborted) throw new Error('Cancelled')
      onProgress({ done: base + start, total: plan.length, label: labelOf(base + start) })
      const reply = await callPull(batch.map((b) => b.job), start)
      for (const r of reply.results) {
        const k = base + r.i
        if (r.ok && r.html) {
          const { job, line } = plan[k]
          files.push(new File([r.html], fileNameFor(job.kind, line, job.from, job.to), { type: 'text/html' }))
        } else failed.push({ label: labelOf(k), error: r.error ?? 'empty answer' })
      }
      if (reply.next === null) break
      if (reply.next <= start) throw new Error('The CRM function made no progress; try a shorter range.')
      start = reply.next
    }
  }
  onProgress({ done: plan.length, total: plan.length, label: '' })
  return { files, failed }
}
