/**
 * Visits Statistics report: one row per rep with AM / PM / PH (pharmacy) blocks, managers on top of their reps with the team's totals.
 * Pure helpers (unit-tested in Node). The database (visits_statistics_range, supabase/102) counts; ratios are computed here from the sums,
 * so a manager row is the team's real ratio and never an average of averages.
 */
import { numOrNull, type RepIdentity } from './reportMath.ts'

export const SHIFTS = ['am', 'pm', 'ph'] as const
export type StatShift = (typeof SHIFTS)[number]
export const SHIFT_NAME: Record<StatShift, string> = { am: 'AM', pm: 'PM', ph: 'PH' }

export interface Counts { visits: number; /** of visits: to accounts outside the rep's list */ offlist: number; planned: number; direct: number; single: number; double: number; working: number; vac: number; ow: number; act: number; field: number; missing: number }
export const ZERO: Counts = { visits: 0, offlist: 0, planned: 0, direct: 0, single: 0, double: 0, working: 0, vac: 0, ow: 0, act: 0, field: 0, missing: 0 }

export interface StatRow extends RepIdentity {
  line_name: string | null
  am: Counts
  pm: Counts
  ph: Counts
}

const n0 = (v: unknown): number => numOrNull(v) ?? 0
const str = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v))

/** The database answers one row per rep and shift ('AM' | 'PM' | 'PH'); this folds them into one StatRow per rep. */
export function toStatRows(raw: Record<string, unknown>[]): StatRow[] {
  const by = new Map<number, StatRow>()
  for (const r of raw) {
    const id = n0(r.rep_id)
    let row = by.get(id)
    if (!row) {
      row = {
        month: '', rep_id: id, line_id: numOrNull(r.line_id), manager_id: numOrNull(r.manager_id), box: str(r.box), rep_code: str(r.rep_code),
        rep_name: str(r.rep_name), manager: str(r.manager), hire_date: str(r.hire_date), line_name: str(r.line_name), am: { ...ZERO }, pm: { ...ZERO }, ph: { ...ZERO },
      }
      by.set(id, row)
    }
    const sh = String(r.shift ?? '').toLowerCase() as StatShift
    if (!SHIFTS.includes(sh)) continue
    row[sh] = {
      visits: n0(r.visits), offlist: n0(r.offlist), planned: n0(r.planned), direct: n0(r.direct), single: n0(r.single_v), double: n0(r.double_v),
      working: n0(r.working), vac: n0(r.vac), ow: n0(r.ow), act: n0(r.act), field: n0(r.field), missing: n0(r.missing),
    }
  }
  return [...by.values()]
}

export function addCounts(a: Counts, b: Counts): Counts {
  return {
    visits: a.visits + b.visits, offlist: a.offlist + b.offlist, planned: a.planned + b.planned, direct: a.direct + b.direct, single: a.single + b.single, double: a.double + b.double,
    working: a.working + b.working, vac: a.vac + b.vac, ow: a.ow + b.ow, act: a.act + b.act, field: a.field + b.field, missing: a.missing + b.missing,
  }
}

/** Sum of a set of reps (a team, or the grand total). */
export function sumRows(rows: StatRow[]): Record<StatShift, Counts> {
  const t = { am: { ...ZERO }, pm: { ...ZERO }, ph: { ...ZERO } }
  for (const r of rows) for (const s of SHIFTS) t[s] = addCounts(t[s], r[s])
  return t
}

/* ---------- the report's own definitions ---------- */
/** Plan Accuracy = visits that came from the plan ÷ all visits (the Hub has the visits, not the plan itself). */
export const planAccuracy = (c: Counts): number | null => (c.visits > 0 ? c.planned / c.visits : null)
/** Non Field Days = Vacation + Activity + Office Work. */
export const nonField = (c: Counts): number => c.vac + c.act + c.ow
/** Call Rate = Visits ÷ (Actual Field Days + Missing Days). */
export const callRate = (c: Counts): number | null => (c.field + c.missing > 0 ? c.visits / (c.field + c.missing) : null)

export type ColKind = 'text' | 'int' | 'pct' | 'rate'
export interface StatCol {
  id: string
  header: string
  /** Block shown above the header on screen ('' = identity). */
  block: '' | StatShift
  kind: ColKind
  /** false = Excel / CSV only. */
  show: boolean
  value: (r: StatRow, c: Counts | null) => string | number | null
}

const identity = (id: string, header: string, show: boolean, f: (r: StatRow) => string | null): StatCol =>
  ({ id, header, block: '', kind: 'text', show, value: (r) => f(r) })

/** Columns in the order of the CRM's report. */
export function buildColumns(): StatCol[] {
  const cols: StatCol[] = [
    identity('territory', 'Territory Name', true, (r) => r.box),
    identity('md', 'MD Name', true, (r) => r.rep_name),
    identity('manager', 'Direct Manager', false, (r) => r.manager),
    identity('line', 'Line', false, (r) => r.line_name),
    identity('code', 'Code', false, (r) => r.rep_code),
  ]
  const c = (s: StatShift, id: string, header: string, kind: ColKind, show: boolean, f: (x: Counts) => number | null): StatCol =>
    ({ id: `${id}_${s}`, header: `${header} ${SHIFT_NAME[s]}`, block: s, kind, show, value: (r, tot) => f(tot ?? r[s]) })
  for (const s of SHIFTS) {
    cols.push(c(s, 'planned', 'Planned Visits', 'int', true, (x) => x.planned))
    cols.push(c(s, 'visits', 'Visits', 'int', true, (x) => x.visits))
    cols.push(c(s, 'offlist', 'Off-List Visits', 'int', true, (x) => x.offlist))
    cols.push(c(s, 'achieved', 'Achieved Visits', 'int', false, (x) => x.planned))
    if (s === 'am') cols.push(c(s, 'direct', 'Direct Visits', 'int', false, (x) => x.direct))
    cols.push(c(s, 'acc', 'Plan Accuracy', 'pct', true, planAccuracy))
    if (s !== 'am') cols.push(c(s, 'direct', 'Direct Visits', 'int', false, (x) => x.direct))
    cols.push(c(s, 'single', 'Single Visits', 'int', false, (x) => x.single))
    cols.push(c(s, 'double', 'Double Visits', 'int', false, (x) => x.double))
  }
  for (const s of SHIFTS) {
    cols.push(c(s, 'working', 'Working Days', 'int', true, (x) => x.working))
    cols.push(c(s, 'nonfield', 'Non Field Days', 'int', true, nonField))
    cols.push(c(s, 'vac', 'Vac.', 'int', false, (x) => x.vac))
    cols.push(c(s, 'ow', 'OW', 'int', false, (x) => x.ow))
    cols.push(c(s, 'act', 'Act.', 'int', false, (x) => x.act))
    cols.push(c(s, 'field', 'Actual Field Days', 'int', true, (x) => x.field))
    cols.push(c(s, 'missing', 'Missing Days', 'int', true, (x) => x.missing))
    cols.push(c(s, 'cr', 'Call Rate', 'rate', true, callRate))
  }
  return cols
}

export function fmtStat(kind: ColKind, v: string | number | null): string {
  if (v === null || v === '') return '—'
  if (typeof v === 'string') return v
  if (kind === 'pct') return `${(v * 100).toFixed(1)}%`
  if (kind === 'rate') return v.toFixed(2)
  if (!Number.isInteger(v)) return v.toLocaleString('en-US', { maximumFractionDigits: 1 })  // pharmacy half days
  return v.toLocaleString('en-US')
}

/* ---------- team layout ---------- */
export interface LayoutRow { key: string; kind: 'manager' | 'rep' | 'total'; rep: StatRow | null; label: string; manager_id: number | null; counts: Record<StatShift, Counts>; members: number }

const cmp = (a: string | null, b: string | null) => (a ?? '￿').localeCompare(b ?? '￿', 'en', { numeric: true, sensitivity: 'base' })

/** Manager row (team totals), then that manager's reps; reps without a manager go last. A grand-total row ends the list. */
export function buildLayout(rows: StatRow[]): LayoutRow[] {
  const teams = new Map<string, StatRow[]>()
  for (const r of rows) {
    const k = r.manager ?? ''
    teams.set(k, [...(teams.get(k) ?? []), r])
  }
  const keys = [...teams.keys()].sort((a, b) => (a === '' ? 1 : b === '' ? -1 : cmp(a, b)))
  const out: LayoutRow[] = []
  for (const k of keys) {
    const reps = [...(teams.get(k) ?? [])].sort((a, b) => cmp(a.box, b.box) || cmp(a.rep_name, b.rep_name))
    out.push({ key: `m:${k}`, kind: 'manager', rep: null, label: k === '' ? 'No manager' : k, manager_id: reps[0]?.manager_id ?? null, counts: sumRows(reps), members: reps.length })
    for (const r of reps) out.push({ key: `r:${r.rep_id}`, kind: 'rep', rep: r, label: r.rep_name ?? '', manager_id: r.manager_id, counts: { am: r.am, pm: r.pm, ph: r.ph }, members: 1 })
  }
  out.push({ key: 'total', kind: 'total', rep: null, label: 'Total', manager_id: null, counts: sumRows(rows), members: rows.length })
  return out
}

/** Cell value of a layout row: reps use their own numbers, team / total rows the sums. */
export function cellOf(col: StatCol, l: LayoutRow): string | number | null {
  if (col.block === '') {
    if (l.kind === 'rep' && l.rep) return col.value(l.rep, null)
    if (col.id === 'territory') return l.kind === 'total' ? '' : `${l.members} reps`
    if (col.id === 'md') return l.label
    if (col.id === 'manager') return l.kind === 'manager' ? l.label : ''
    return ''
  }
  return col.value(l.rep ?? ({} as StatRow), l.counts[col.block])
}

/** Excel / CSV: every column, one line per layout row (team rows keep their label in MD Name). */
export function exportRows(layout: LayoutRow[]): Record<string, string | number | null>[] {
  const cols = buildColumns()
  return layout.map((l, i) => {
    const o: Record<string, string | number | null> = { '#': l.kind === 'rep' ? i + 1 : '' }
    for (const c of cols) {
      const v = cellOf(c, l)
      o[c.header] = typeof v === 'number' && c.kind === 'pct' ? Math.round(v * 1000) / 10 : typeof v === 'number' && c.kind === 'rate' ? Math.round(v * 100) / 100 : v
    }
    return o
  })
}

export const statsFileName = (from: string, to: string): string => `visits-statistics-${from}_${to}`
