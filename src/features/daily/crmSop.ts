import { invokeCrm } from '../uploads/visits/crmPull'

interface Reply { results: { i: number; ok: boolean; html?: string; error?: string }[]; next: number | null }
export interface SopJob { label: string; team: number; sop: 1 | 2 | 3; name: string }

/**
 * What the Daily Reporting page needs for one day: PM, AM and Pharmacy of CIRA 1 / 2 / 3 (CRM teams 1 / 3 / 4) and the Pharmacy Line (team 9, Pharmacy).
 * The file name carries PM / AM / PHARMA so the page picks the type; the line comes from the report's own "A" rows.
 */
export const SOP_JOBS: SopJob[] = [
  ...([[1, 1], [2, 3], [3, 4]] as const).flatMap(([line, team]) => ([[1, 'PM'], [2, 'AM'], [3, 'PHARMA']] as const).map(([sop, tag]) => ({ label: `CIRA ${line} ${tag === 'PHARMA' ? 'Pharmacy' : tag}`, team, sop, name: `${tag}_CIRA${line}` }))),
  { label: 'Pharmacy Line', team: 9, sop: 3, name: 'PHARMA_PharmacyLine' },
]

/** The CRM page wraps the report in header / menu tables: keep only the biggest table (the report) so the spreadsheet reader sees one clean sheet. */
export function reportTableOnly(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const tables = [...doc.querySelectorAll('table')].sort((a, b) => b.rows.length - a.rows.length)
  return tables.length === 0 ? html : `<html><head><meta charset="utf-8"></head><body>${tables[0].outerHTML}</body></html>`
}

export interface SopPullOutcome { files: File[]; failed: { label: string; error: string }[] }

/** One request per report (about 2 seconds each), returned as in-memory .xls (HTML) files that the page reads like dropped files. */
export async function pullSopFromCrm(date: string, onProgress: (done: number, total: number, label: string) => void, signal?: AbortSignal): Promise<SopPullOutcome> {
  if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw new Error('Pick the date first.')
  const files: File[] = []
  const failed: { label: string; error: string }[] = []
  for (let k = 0; k < SOP_JOBS.length; k++) {
    if (signal?.aborted) throw new Error('Cancelled')
    const j = SOP_JOBS[k]
    onProgress(k, SOP_JOBS.length, j.label)
    try {
      const reply = await invokeCrm<Reply>({ jobs: [{ kind: 'sop', team: j.team, sop: j.sop, from: date, to: date }], start: 0 })
      const r = reply.results[0]
      if (r?.ok && r.html) files.push(new File([reportTableOnly(r.html)], `${j.name}_${date}.xls`, { type: 'text/html' }))
      else failed.push({ label: j.label, error: r?.error ?? 'empty answer' })
    } catch (e) { failed.push({ label: j.label, error: e instanceof Error ? e.message : 'failed' }) }
  }
  onProgress(SOP_JOBS.length, SOP_JOBS.length, '')
  return { files, failed }
}
