import * as XLSX from 'xlsx'
import { invokeCrm } from '../visits/crmPull'
import { CRM_LINES } from '../visits/crmPlan'
import { parseCoachingSummary, toCoachingAoa, type CrmCoachingRow } from './coachingCrm'

interface EmpsReply { emps: { id: number; name: string }[] }
interface SummaryReply { coaching: { emp: number; ok: boolean; html?: string; error?: string }[]; next: number | null }
export interface CoachingPullOutcome { files: File[]; rows: number; visits: number; failed: { label: string; error: string }[] }

/** Most employees per Edge Function call (it logs in once per call and reads them one at a time). */
const PER_CALL = 30

/** Reads each employee's Performance Summary for the month and returns ONE workbook in the coaching upload's own 10-column layout. */
export async function pullCoachingFromCrm(lines: number[], month: string, onProgress: (p: { done: number; total: number; label: string }) => void, signal?: AbortSignal): Promise<CoachingPullOutcome> {
  if (!/^\d{4}-\d{2}$/.test(month)) throw new Error('Pick a month.')
  const plan = CRM_LINES.filter((l) => lines.includes(l.line))
  const rows: CrmCoachingRow[] = []
  const failed: { label: string; error: string }[] = []
  for (let k = 0; k < plan.length; k++) {
    const l = plan[k]
    const list = (await invokeCrm<EmpsReply>({ coaching: { team: l.team, month } })).emps
    for (let base = 0; base < list.length; base += PER_CALL) {
      const batch = list.slice(base, base + PER_CALL)
      let start = 0
      while (start < batch.length) {
        if (signal?.aborted) throw new Error('Cancelled')
        onProgress({ done: k * 1000 + base + start, total: plan.length * 1000, label: `${l.label}: ${batch[start].name}` })
        const reply = await invokeCrm<SummaryReply>({ coaching: { team: l.team, month, emps: batch.map((e) => e.id) }, start })
        for (const r of reply.coaching) {
          const e = batch.find((x) => x.id === r.emp)
          if (r.ok && r.html && e) rows.push(...parseCoachingSummary(r.html, { team_name: l.label, emp_id: String(e.id), emp_name: e.name, month }))
          else if (!r.ok) failed.push({ label: `${l.label} ${e?.name ?? r.emp}`, error: r.error ?? 'failed' })
        }
        if (reply.next === null) break
        if (reply.next <= start) throw new Error('The CRM function made no progress.')
        start = reply.next
      }
    }
  }
  onProgress({ done: 1, total: 1, label: '' })
  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(toCoachingAoa(rows)), 'coaching')
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer
  const file = new File([buf], `coaching_crm_${month}.xlsx`, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  return { files: rows.length ? [file] : [], rows: rows.length, visits: new Set(rows.map((r) => r.visit_id)).size, failed }
}
