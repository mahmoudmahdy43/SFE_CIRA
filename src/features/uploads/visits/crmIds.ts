import { rpc } from '../../../lib/api/core'
import { supabase } from '../../../lib/supabase'

/** Visit ids per Edge Function call (it stops itself at its time budget and answers with `next`). */
const PER_CALL = 150
const SAVE_CHUNK = 300

interface Detail { id: number; account_id: string | null; doctor_id: string | null; visit_time: string | null; error?: string }
interface DetailReply { details: Detail[]; next: number | null }
interface LoadResult { received: number; visit_rows_linked: number; ids_not_in_doctors_table: number; months: string[] }
interface ApplyResult { visit_rows_linked: number; months: string[] }

export interface IdsProgress { done: number; total: number; phase: string }
export interface IdsOutcome { pending: number; read: number; failed: number; withoutIds: number; notInDoctors: number; rowsLinked: number; firstError: string | null }

async function callDetail(ids: number[], start: number): Promise<DetailReply> {
  const { data, error } = await supabase.functions.invoke('crm-pull', { body: { ids, start } })
  if (error) {
    let msg = error.message
    const ctx = (error as { context?: Response }).context
    if (ctx && typeof ctx.json === 'function') {
      try { const j = await ctx.json() as { error?: string }; if (j?.error) msg = j.error } catch { /* generic message */ }
    }
    throw new Error(msg)
  }
  return data as DetailReply
}

/**
 * Reads Account ID / Doctor ID of each visit from the CRM detail page and links the visits by ID.
 * Saved as it goes, so a cancel or a failure keeps what was already read; running it again continues with the rest.
 */
export async function fetchCrmIds(from: string, to: string, onlyUnlinked: boolean, onProgress: (p: IdsProgress) => void, signal?: AbortSignal): Promise<IdsOutcome> {
  const out: IdsOutcome = { pending: 0, read: 0, failed: 0, withoutIds: 0, notInDoctors: 0, rowsLinked: 0, firstError: null }
  onProgress({ done: 0, total: 0, phase: 'Finding visits that need IDs' })
  const ids = (await rpc<number[] | null>('pending_crm_ids', { p_from: from, p_to: to, p_only_unlinked: onlyUnlinked })) ?? []
  out.pending = ids.length
  const months = new Set<string>()
  let done = 0
  try {
    for (let base = 0; base < ids.length; base += PER_CALL) {
      const batch = ids.slice(base, base + PER_CALL)
      let start = 0
      while (start < batch.length) {
        if (signal?.aborted) throw new Error('Cancelled')
        onProgress({ done: base + start, total: ids.length, phase: 'Reading IDs from the CRM' })
        const reply = await callDetail(batch, start)
        const good: { visit_id: number; account_id: string; doctor_id: string; visit_time: string | null }[] = []
        for (const d of reply.details) {
          if (d.error) { out.failed++; out.firstError ??= d.error } else if (d.account_id && d.doctor_id) good.push({ visit_id: d.id, account_id: d.account_id, doctor_id: d.doctor_id, visit_time: d.visit_time }); else out.withoutIds++
        }
        for (let i = 0; i < good.length; i += SAVE_CHUNK) {
          const r = await rpc<LoadResult>('load_crm_visit_ids', { p_rows: good.slice(i, i + SAVE_CHUNK) })
          out.read += r.received; out.rowsLinked += r.visit_rows_linked; out.notInDoctors += r.ids_not_in_doctors_table
          r.months.forEach((m) => months.add(m))
        }
        done += reply.details.length
        if (reply.next === null) break
        if (reply.next <= start) throw new Error('The CRM function made no progress; try a shorter range.')
        start = reply.next
      }
    }
  } finally {
    // Whatever happened, make the stored IDs effective for the period and refresh the affected months.
    onProgress({ done, total: ids.length, phase: 'Applying IDs and refreshing' })
    const applied = await rpc<ApplyResult>('apply_crm_ids', { p_from: from, p_to: to })
    applied.months.forEach((m) => months.add(m))
    for (const m of [...months].sort()) {
      await rpc('refresh_month', { p_month: m })
      await rpc('refresh_joint_days', { p_month: m })
      await rpc('refresh_manager_cover', { p_month: m })
    }
  }
  return out
}
