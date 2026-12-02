/** Pure planning for "Pull from CRM": which report requests to send and how the answers are named. Unit-tested. */
import { addDaysIso } from '../../../lib/norm.ts'

export type CrmKind = 'visits' | 'gps' | 'leaves'
export interface CrmJob { kind: CrmKind; team: number; from: string; to: string; /** CRM employee id: one person's report instead of the team's */ emp?: number }
export interface CrmLine { line: number; team: number; label: string }

/** Hub line number -> CRM team id (CIRA 1 = team 1, CIRA 2 = team 3, CIRA 3 = team 4). */
export const CRM_LINES: CrmLine[] = [
  { line: 1, team: 1, label: 'CIRA 1' },
  { line: 2, team: 3, label: 'CIRA 2' },
  { line: 3, team: 4, label: 'CIRA 3' },
]

/** Days per request: a week of one line is about 2 MB and a few seconds. */
export const CHUNK_DAYS = 7
/** Most days one pull may cover (keeps a mistaken range from hammering the CRM). */
export const MAX_DAYS = 93

export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1

export function validRange(from: string, to: string): string | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(from) || !/^\d{4}-\d\d-\d\d$/.test(to)) return 'Pick both dates.'
  if (from > to) return 'The start date is after the end date.'
  if (daysBetween(from, to) > MAX_DAYS) return `Pick at most ${MAX_DAYS} days at a time.`
  return null
}

/** Weekly chunks of [from, to], inclusive. */
export function chunkRange(from: string, to: string, days = CHUNK_DAYS): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = []
  for (let a = from; a <= to; a = addDaysIso(a, days)) {
    const b = addDaysIso(a, days - 1)
    out.push({ from: a, to: b > to ? to : b })
  }
  return out
}

/** One visits job (and one GPS job when asked) per line and chunk, visits first so the GPS finds them. Pure, deterministic order. */
export function buildJobs(lines: number[], from: string, to: string, withGps: boolean, gpsOnly = false): { job: CrmJob; line: number }[] {
  const out: { job: CrmJob; line: number }[] = []
  for (const l of CRM_LINES) {
    if (!lines.includes(l.line)) continue
    for (const c of chunkRange(from, to)) {
      if (!gpsOnly) out.push({ job: { kind: 'visits', team: l.team, ...c }, line: l.line })
      if (withGps || gpsOnly) out.push({ job: { kind: 'gps', team: l.team, ...c }, line: l.line })
    }
  }
  return out
}

/** "c_1_…" makes the upload wizard suggest line 1 (guessLineNumber); the date range keeps the names unique. */
export function fileNameFor(kind: CrmKind, line: number, from: string, to: string, emp?: number): string {
  return `${kind === 'gps' ? 'gps_' : ''}c_${line}_${from}_${to}${emp ? `_e${emp}` : ''}.xls`
}

/**
 * Extra jobs for people the team report leaves out (resigned / inactive): one report per person for the whole range.
 * `extra` = { team: employee ids } of the people NOT in the team's default list.
 */
export function buildInactiveJobs(lines: number[], from: string, to: string, withGps: boolean, extra: Record<number, number[]>, gpsOnly = false): { job: CrmJob; line: number }[] {
  const out: { job: CrmJob; line: number }[] = []
  for (const l of CRM_LINES) {
    if (!lines.includes(l.line)) continue
    for (const emp of extra[l.team] ?? []) {
      if (!gpsOnly) out.push({ job: { kind: 'visits', team: l.team, from, to, emp }, line: l.line })
      if (withGps || gpsOnly) out.push({ job: { kind: 'gps', team: l.team, from, to, emp }, line: l.line })
    }
  }
  return out
}

/** The ids in the other status lists of the CRM employee drop-down that the default list ('1') does not have. */
export function inactiveIds(lists: Record<string, { id: number }[]>): number[] {
  const base = new Set((lists['1'] ?? []).map((e) => e.id))
  const out = new Set<number>()
  for (const [k, list] of Object.entries(lists)) if (k !== '1') for (const e of list) if (!base.has(e.id)) out.add(e.id)
  return [...out].sort((a, b) => a - b)
}
