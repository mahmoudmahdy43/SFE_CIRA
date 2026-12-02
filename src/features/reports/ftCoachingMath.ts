/**
 * Coaching: Field Trainer vs Manager. One row per rep: the Field Trainer's average per skill next to the manager's, over a period.
 * Averages are taken over the VISITS' skill scores (a manager who coached 4 times counts 4 visits), never over monthly averages.
 * Pure helpers (unit-tested in Node): the model, the screen rows and the Excel workbook (Summary / Skills / About / Data / one sheet per rep).
 * The workbook's averages are Excel formulas over its Data sheet, so a PivotTable on Data and the formulas always agree.
 */
import type { GridSheet, GridSheetCell } from '../../lib/xlsxExport.ts'

/** The only evaluator treated as Field Trainer (the others of the Training group are kept in Data as "Other"). */
export const FIELD_TRAINER = 'Ahmed Niazi'
export const NO_EVAL = 'No evaluation'
export type Role = 'Field Trainer' | 'Manager' | 'Other'

const norm = (s: string | null | undefined): string => (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
export function roleOf(evaluator: string | null, evalGroup: string): Role {
  if (norm(evaluator) === norm(FIELD_TRAINER)) return 'Field Trainer'
  return evalGroup.toUpperCase() === 'MANAGER' ? 'Manager' : 'Other'
}

export interface PackVisit { visit_id: string; visit_date: string | null; month: string; evaluator: string | null; eval_group: string; scores: Record<string, number> }
export interface PackRep { rep_key: string; rep_id: number | null; rep_name: string; rep_code: string | null; line: string | null; manager: string | null; box: string | null; visits: PackVisit[] }
export interface Skill { code: string; name: string }
export interface Pack { reps: PackRep[]; skills: Skill[]; from: string; to: string }

export interface DataRow {
  rep_key: string; rep_name: string; line: string; box: string; manager: string; month: string; date: string; evaluator: string; role: Role
  skill_code: string; skill: string; score: number
}

/** One row per visit x skill (the Data sheet). Reps without any visit have none. */
export function dataRows(p: Pack): DataRow[] {
  const out: DataRow[] = []
  for (const r of p.reps) {
    for (const v of r.visits) {
      const role = roleOf(v.evaluator, v.eval_group)
      for (const s of p.skills) {
        const score = v.scores[s.code]
        if (score === undefined) continue
        out.push({ rep_key: r.rep_key, rep_name: r.rep_name, line: r.line ?? '', box: r.box ?? '', manager: r.manager ?? '', month: v.month.slice(0, 7), date: v.visit_date ?? '', evaluator: v.evaluator ?? '', role, skill_code: s.code, skill: s.name, score })
      }
    }
  }
  return out
}

const mean = (xs: number[]): number | null => (xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length)

export interface RepRow {
  rep: PackRep
  ftVisits: number; mgrVisits: number; ftAvg: number | null; mgrAvg: number | null
  /** Field Trainer − Manager; null unless both exist. */
  gap: number | null
  ftDates: string[]; mgrDates: string[]
}
export function repRows(p: Pack): RepRow[] {
  return p.reps.map((rep) => {
    const by = (role: Role) => rep.visits.filter((v) => roleOf(v.evaluator, v.eval_group) === role)
    const scores = (role: Role) => by(role).flatMap((v) => p.skills.flatMap((s) => (v.scores[s.code] === undefined ? [] : [v.scores[s.code]])))
    const ftAvg = mean(scores('Field Trainer')); const mgrAvg = mean(scores('Manager'))
    const dates = (role: Role) => by(role).flatMap((v) => (v.visit_date ? [v.visit_date] : [])).sort()
    return { rep, ftVisits: by('Field Trainer').length, mgrVisits: by('Manager').length, ftAvg, mgrAvg, gap: ftAvg !== null && mgrAvg !== null ? ftAvg - mgrAvg : null, ftDates: dates('Field Trainer'), mgrDates: dates('Manager') }
  })
}

const cmpText = (a: string | null, b: string | null) => (a ?? '￿').localeCompare(b ?? '￿', 'en', { numeric: true, sensitivity: 'base' })
export const orderRows = (rows: RepRow[]): RepRow[] => [...rows].sort((a, b) => cmpText(a.rep.line, b.rep.line) || cmpText(a.rep.manager, b.rep.manager) || cmpText(a.rep.box, b.rep.box) || cmpText(a.rep.rep_name, b.rep.rep_name))

export function filterRepRows(rows: RepRow[], f: { line: string | null; manager: string; search: string }): RepRow[] {
  const q = f.search.trim().toLowerCase()
  return rows.filter((r) => (f.line === null || r.rep.line === f.line) && (f.manager === '' || r.rep.manager === f.manager) &&
    (q === '' || [r.rep.rep_name, r.rep.rep_code, r.rep.box].some((v) => v !== null && v.toLowerCase().includes(q))))
}

/** Company-wide average per skill and role (the Skills sheet). */
export function skillAverages(p: Pack): { skill: Skill; mgr: number | null; ft: number | null }[] {
  const rows = dataRows(p)
  return p.skills.map((skill) => ({
    skill,
    mgr: mean(rows.filter((r) => r.skill_code === skill.code && r.role === 'Manager').map((r) => r.score)),
    ft: mean(rows.filter((r) => r.skill_code === skill.code && r.role === 'Field Trainer').map((r) => r.score)),
  }))
}

/* ------------------------------------ Excel ------------------------------------ */
const P = { navy: '#20293A', slate: '#39465C', white: '#FFFFFF', green: '#1B7A45', greenBody: '#EAF7EE', red: '#B81F27', redBody: '#FDEDED', amberBody: '#FFF6D6', grey: '#667085', zebra: '#F4F6F8', line: '#D5D9DE', sub: '#E7EBF0' }
const rgb = (h: string) => h.replace('#', '')
type Style = Record<string, unknown>
const st = (bg: string | null, color: string, x: { bold?: boolean; italic?: boolean; sz?: number; h?: 'left' | 'center' | 'right'; wrap?: boolean; border?: boolean } = {}): Style => ({
  ...(bg ? { fill: { patternType: 'solid', fgColor: { rgb: rgb(bg) } } } : {}),
  font: { name: 'Calibri', color: { rgb: rgb(color) }, bold: !!x.bold, italic: !!x.italic, sz: x.sz ?? 10 },
  alignment: { horizontal: x.h ?? 'center', vertical: 'center', wrapText: !!x.wrap },
  ...(x.border ? { border: { bottom: { style: 'thin', color: { rgb: rgb(P.line) } } } } : {}),
})
const scoreFill = (v: number | null): string | null => (v === null ? null : v >= 4 ? P.greenBody : v >= 3 ? P.amberBody : P.redBody)

/** Excel date serial of YYYY-MM-DD (null for anything else). */
export function serial(iso: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso)
  return m ? Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86_400_000) : null
}
const fmtDay = (iso: string): string => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${+m[3]} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+m[2] - 1]}` : iso }
const MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const periodText = (from: string, to: string): string => { const f = (m: string) => `${MON[+m.slice(5, 7) - 1]} ${m.slice(0, 4)}`; return from.slice(0, 7) === to.slice(0, 7) ? f(from) : `${f(from)} – ${f(to)}` }

/** Unique, Excel-safe sheet names (max 31, none of []:*?/\, no repeats). */
export function sheetNames(names: string[], taken: string[] = []): string[] {
  const used = new Set(taken.map((t) => t.toLowerCase()))
  return names.map((n) => {
    const base = (n.replace(/[[\]:*?/\\]/g, ' ').replace(/\s+/g, ' ').trim() || 'Rep').slice(0, 31)
    let name = base
    for (let k = 2; used.has(name.toLowerCase()); k++) name = `${base.slice(0, 31 - ` (${k})`.length)} (${k})`
    used.add(name.toLowerCase())
    return name
  })
}
const q = (name: string) => `'${name.replace(/'/g, "''")}'`
const lit = (s: string) => `"${s.replace(/"/g, '""')}"`

export function buildPackSheets(p: Pack): GridSheet[] {
  const per = periodText(p.from, p.to)
  const rows = orderRows(repRows(p)).filter((r) => r.rep.visits.length > 0)
  const data = dataRows({ ...p, reps: rows.map((r) => r.rep) })
  const last = data.length + 1
  const rng = (col: string) => `Data!$${col}$2:$${col}$${Math.max(last, 2)}`
  const avgf = (key: string | null, role: Role, skillRef: string | null): string =>
    `IFERROR(AVERAGEIFS(${rng('L')},${key === null ? '' : `${rng('A')},${lit(key)},`}${skillRef === null ? '' : `${rng('J')},${skillRef},`}${rng('I')},${lit(role)}),${lit(NO_EVAL)})`
  const val = (n: number | null): GridSheetCell['v'] => (n === null ? NO_EVAL : n)
  const scoreCell = (n: number | null, f: string): GridSheetCell => n === null
    ? { v: NO_EVAL, f, s: st(null, P.grey, { italic: true, border: true }) }
    : { v: n, f, z: '0.00', s: st(scoreFill(n), P.navy, { bold: true, border: true }) }
  const names = sheetNames(rows.map((r) => r.rep.rep_name), ['Summary', 'Skills', 'About', 'Data'])
  const band = (n: number, title: string, subtitle: string, back = false): { cells: GridSheetCell[][]; merges: NonNullable<GridSheet['merges']>; heights: (number | undefined)[] } => {
    const blank = (): GridSheetCell[] => Array.from({ length: n }, () => ({ v: null }))
    const row = (v: string, s: Style): GridSheetCell[] => { const r = blank(); r[0] = { v, s }; for (let c = 1; c < n; c++) r[c] = { v: null, s }; return r }
    const merges: NonNullable<GridSheet['merges']> = [0, 1].map((r) => ({ s: { r, c: 0 }, e: { r, c: n - 1 } }))
    // every sheet but the Summary starts with a button back to it (the spacer row under the title)
    let spacer = blank()
    if (back) {
      const bs = { ...st(P.sub, P.green, { bold: true, h: 'left' }), font: { name: 'Calibri', sz: 11, bold: true, underline: true, color: { rgb: rgb(P.green) } } }
      spacer = blank(); spacer[0] = { v: BACK_LABEL, s: bs, link: "#'Summary'!A1" }
      for (let c = 1; c < Math.min(3, n); c++) spacer[c] = { v: null, s: bs }
      merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: Math.min(3, n) - 1 } })
    }
    return {
      cells: [row(title, st(P.navy, P.white, { bold: true, sz: 16 })), row(subtitle, st(P.green, P.white, { bold: true })), spacer],
      merges, heights: [30, 20, back ? 22 : 6],
    }
  }
  const head = (labels: string[]): GridSheetCell[] => labels.map((l) => ({ v: l, s: st(P.slate, P.white, { bold: true, wrap: true }) }))
  const TITLE = 'COACHING — FIELD TRAINER vs MANAGER'
  const BACK_LABEL = '← Back to Summary (first page)'
  const sheets: GridSheet[] = []

  // Summary
  {
    const n = 10
    const b = band(n, TITLE, `PERIOD: ${per.toUpperCase()}   |   ${rows.length} REPS WITH COACHING   |   FIELD TRAINER: ${FIELD_TRAINER.toUpperCase()}`)
    b.cells.push(head(['Line', 'Rep', 'Rep code', 'Box', 'Manager', 'Manager coachings', 'Manager avg', 'Field Trainer coachings', 'Field Trainer avg', 'Gap (FT − Mgr)'])); b.heights.push(34)
    const first = b.cells.length
    rows.forEach((r, i) => {
      const bg = i % 2 === 1 ? P.zebra : null
      const tx = st(bg, P.navy, { h: 'left', border: true }); const nm = st(bg, P.navy, { bold: true, border: true })
      const rr = b.cells.length + 1 // 1-based Excel row of this line
      b.cells.push([
        { v: r.rep.line ?? '', s: tx }, { v: r.rep.rep_name, s: { ...tx, font: { name: 'Calibri', sz: 10, bold: true, underline: true, color: { rgb: rgb(P.green) } } }, link: `#${q(names[i])}!A1` },
        { v: r.rep.rep_code ?? '', s: tx }, { v: r.rep.box ?? '', s: tx }, { v: r.rep.manager ?? '', s: tx },
        { v: r.mgrVisits, s: nm }, scoreCell(r.mgrAvg, avgf(r.rep.rep_key, 'Manager', null)),
        { v: r.ftVisits, s: nm }, scoreCell(r.ftAvg, avgf(r.rep.rep_key, 'Field Trainer', null)),
        { v: r.gap === null ? '—' : r.gap, f: `IF(AND(ISNUMBER(G${rr}),ISNUMBER(I${rr})),I${rr}-G${rr},"—")`, z: '+0.00;-0.00;0.00', s: nm },
      ])
      b.heights.push(20)
    })
    const allMgr = mean(data.filter((d) => d.role === 'Manager').map((d) => d.score)); const allFt = mean(data.filter((d) => d.role === 'Field Trainer').map((d) => d.score))
    const tot = st(P.navy, P.white, { bold: true }); const rr = b.cells.length + 1
    b.cells.push([
      { v: 'Company', s: { ...tot, alignment: { horizontal: 'left', vertical: 'center' } } }, ...Array.from({ length: 4 }, () => ({ v: null, s: tot })),
      { v: rows.reduce((a, r) => a + r.mgrVisits, 0), s: tot }, { v: val(allMgr), f: avgf(null, 'Manager', null), z: '0.00', s: tot },
      { v: rows.reduce((a, r) => a + r.ftVisits, 0), s: tot }, { v: val(allFt), f: avgf(null, 'Field Trainer', null), z: '0.00', s: tot },
      { v: allMgr !== null && allFt !== null ? allFt - allMgr : '—', f: `IF(AND(ISNUMBER(G${rr}),ISNUMBER(I${rr})),I${rr}-G${rr},"—")`, z: '+0.00;-0.00;0.00', s: tot },
    ]); b.heights.push(24)
    sheets.push({ name: 'Summary', cells: b.cells, merges: b.merges, heights: b.heights, widths: [11, 28, 12, 26, 24, 12, 12, 14, 14, 13], freeze: { rows: first, cols: 2 }, autofilter: { row: first - 1, fromCol: 0, toCol: n - 1, lastRow: first - 1 + rows.length }, print: { landscape: true }, tabColor: rgb(P.navy) })
  }

  // Skills (company)
  {
    const n = 5
    const b = band(n, TITLE, `COMPANY AVERAGE PER SKILL   |   ${per.toUpperCase()}`, true)
    b.cells.push(head(['Code', 'Skill', 'Manager avg', 'Field Trainer avg', 'Gap (FT − Mgr)'])); b.heights.push(34)
    skillAverages({ ...p, reps: rows.map((r) => r.rep) }).forEach((s, i) => {
      const rr = b.cells.length + 1; const bg = i % 2 === 1 ? P.zebra : null
      b.cells.push([
        { v: s.skill.code, s: st(bg, P.navy, { border: true }) }, { v: s.skill.name, s: st(bg, P.navy, { h: 'left', border: true }) },
        scoreCell(s.mgr, avgf(null, 'Manager', `$A${rr}`)), scoreCell(s.ft, avgf(null, 'Field Trainer', `$A${rr}`)),
        { v: s.mgr !== null && s.ft !== null ? s.ft - s.mgr : '—', f: `IF(AND(ISNUMBER(C${rr}),ISNUMBER(D${rr})),D${rr}-C${rr},"—")`, z: '+0.00;-0.00;0.00', s: st(bg, P.navy, { bold: true, border: true }) },
      ]); b.heights.push(20)
    })
    sheets.push({ name: 'Skills', cells: b.cells, merges: b.merges, heights: b.heights, widths: [8, 46, 14, 16, 14], print: {}, tabColor: rgb(P.green) })
  }

  // About
  {
    const n = 2
    const b = band(n, TITLE, 'HOW TO READ THIS FILE', true)
    const lines: [string, string][] = [
      ['Period', per],
      ['Scale', 'Each skill is scored 1 to 5 in the CRM coaching form (15 skills).'],
      ['Field Trainer', `Evaluations done by ${FIELD_TRAINER}.`],
      ['Manager', "Evaluations done by the rep's direct manager (District Manager)."],
      ['Average', 'The average of the skill scores of every coaching visit in the period. If a manager coached the rep 4 times in the month, the 4 visits are averaged (not the monthly averages).'],
      ['Gap', 'Field Trainer average − Manager average. Positive = the Field Trainer scored higher. Empty when one of them did not evaluate the rep.'],
      ['No evaluation', 'The rep has no coaching from that evaluator in the period.'],
      ['Colours', 'Green = 4.0 and above, yellow = 3.0 to 3.99, red = below 3.0 (colours are fixed when the file is created).'],
      ['Formulas', 'Every average is an Excel formula over the Data sheet. Data has one line per visit and skill: insert a PivotTable on it for any other cut.'],
      ['Rep sheets', 'One sheet per rep, named after the rep. Click a rep in Summary to jump to it.'],
    ]
    lines.forEach(([k, v], i) => { b.cells.push([{ v: k, s: st(i % 2 ? P.zebra : null, P.navy, { bold: true, h: 'left', border: true }) }, { v, s: st(i % 2 ? P.zebra : null, P.navy, { h: 'left', wrap: true, border: true }) }]); b.heights.push(v.length > 90 ? 34 : 20) })
    sheets.push({ name: 'About', cells: b.cells, merges: b.merges, heights: b.heights, widths: [18, 100], tabColor: rgb(P.grey) })
  }

  // Data
  {
    const heads = ['Rep key', 'Rep', 'Line', 'Box', 'Manager', 'Month', 'Date', 'Evaluator', 'Role', 'Skill code', 'Skill', 'Score']
    const hs = st(P.slate, P.white, { bold: true, wrap: true })
    const cells: GridSheetCell[][] = [[...heads.map((h) => ({ v: h, s: hs })), { v: null }, { v: BACK_LABEL, s: { ...st(P.sub, P.green, { bold: true, h: 'left' }), font: { name: 'Calibri', sz: 11, bold: true, underline: true, color: { rgb: rgb(P.green) } } }, link: "#'Summary'!A1" }]]
    for (const d of data) {
      const t = st(null, P.navy, { h: 'left' })
      const ser = serial(d.date)
      cells.push([
        { v: d.rep_key, s: t }, { v: d.rep_name, s: t }, { v: d.line, s: t }, { v: d.box, s: t }, { v: d.manager, s: t }, { v: d.month, s: t },
        ser === null ? { v: d.date, s: t } : { v: ser, z: 'dd-mmm-yyyy', s: st(null, P.navy) },
        { v: d.evaluator, s: t }, { v: d.role, s: t }, { v: d.skill_code, s: t }, { v: d.skill, s: t }, { v: d.score, s: st(null, P.navy) },
      ])
    }
    sheets.push({ name: 'Data', cells, widths: [14, 26, 10, 24, 24, 9, 12, 20, 14, 10, 40, 8, 3, 32], freeze: { rows: 1, cols: 0 }, autofilter: { row: 0, fromCol: 0, toCol: heads.length - 1, lastRow: data.length }, tabColor: rgb(P.grey) })
  }

  // one sheet per rep
  rows.forEach((r, i) => {
    const n = 5
    const b = band(n, TITLE, `${r.rep.rep_name.toUpperCase()}   |   ${per.toUpperCase()}`, true)
    const lab = st(P.sub, P.navy, { bold: true, h: 'left' }); const v = st(null, P.navy, { h: 'left' })
    const info = (a: string, av: string, c: string, cv: string) => { b.cells.push([{ v: a, s: lab }, { v: av, s: v }, { v: c, s: lab }, { v: cv, s: v }, { v: null, s: v }]); b.heights.push(18) }
    info('Rep', r.rep.rep_name, 'Line', r.rep.line ?? '')
    info('Box', r.rep.box ?? '', 'Manager', r.rep.manager ?? '')
    info('Rep code', r.rep.rep_code ?? '', 'Period', per)
    const dts = (x: string[]) => (x.length === 0 ? NO_EVAL : `${x.length} coaching${x.length === 1 ? '' : 's'} — ${x.map(fmtDay).join(', ')}`)
    for (const [label, text] of [[`Manager coachings`, dts(r.mgrDates.length ? r.mgrDates : [])], [`Field Trainer coachings`, dts(r.ftDates)]] as [string, string][]) {
      const k = b.cells.length
      b.cells.push([{ v: label, s: lab }, { v: text, s: v }, ...Array.from({ length: 3 }, () => ({ v: null, s: v }))]); b.heights.push(18)
      b.merges.push({ s: { r: k, c: 1 }, e: { r: k, c: n - 1 } })
    }
    b.cells.push(Array.from({ length: n }, () => ({ v: null }))); b.heights.push(8)
    b.cells.push(head(['Code', 'Skill', 'Manager (avg)', 'Field Trainer (avg)', 'Gap (FT − Mgr)'])); b.heights.push(34)
    const key = r.rep.rep_key
    p.skills.forEach((sk, k) => {
      const rr = b.cells.length + 1; const bg = k % 2 === 1 ? P.zebra : null
      const mv = mean(data.filter((d) => d.rep_key === key && d.skill_code === sk.code && d.role === 'Manager').map((d) => d.score))
      const fv = mean(data.filter((d) => d.rep_key === key && d.skill_code === sk.code && d.role === 'Field Trainer').map((d) => d.score))
      b.cells.push([
        { v: sk.code, s: st(bg, P.navy, { border: true }) }, { v: sk.name, s: st(bg, P.navy, { h: 'left', border: true }) },
        scoreCell(mv, avgf(key, 'Manager', `$A${rr}`)), scoreCell(fv, avgf(key, 'Field Trainer', `$A${rr}`)),
        { v: mv !== null && fv !== null ? fv - mv : '—', f: `IF(AND(ISNUMBER(C${rr}),ISNUMBER(D${rr})),D${rr}-C${rr},"—")`, z: '+0.00;-0.00;0.00', s: st(bg, P.navy, { bold: true, border: true }) },
      ]); b.heights.push(20)
    })
    const rr = b.cells.length + 1; const tot = st(P.navy, P.white, { bold: true })
    b.cells.push([
      { v: 'Overall', s: { ...tot, alignment: { horizontal: 'left', vertical: 'center' } } }, { v: null, s: tot },
      { v: val(r.mgrAvg), f: avgf(key, 'Manager', null), z: '0.00', s: tot }, { v: val(r.ftAvg), f: avgf(key, 'Field Trainer', null), z: '0.00', s: tot },
      { v: r.gap === null ? '—' : r.gap, f: `IF(AND(ISNUMBER(C${rr}),ISNUMBER(D${rr})),D${rr}-C${rr},"—")`, z: '+0.00;-0.00;0.00', s: tot },
    ]); b.heights.push(24)
    b.cells.push(Array.from({ length: n }, () => ({ v: null }))); b.heights.push(8)
    const note = b.cells.length
    b.cells.push([{ v: '← Summary  |  Scores are 1–5. Green ≥ 4.0, yellow 3.0–3.99, red < 3.0. See the About sheet for definitions.', s: st(null, P.grey, { italic: true, h: 'left', sz: 9 }), link: "#'Summary'!A1" }, ...Array.from({ length: n - 1 }, () => ({ v: null }))]); b.heights.push(16)
    b.merges.push({ s: { r: note, c: 0 }, e: { r: note, c: n - 1 } })
    sheets.push({ name: names[i], cells: b.cells, merges: b.merges, heights: b.heights, widths: [8, 40, 15, 17, 14], print: {}, tabColor: rgb(r.gap === null ? P.grey : r.gap >= 0 ? P.green : P.red) })
  })
  return sheets
}

/** Summary lines as flat rows (CSV). */
export function csvRows(rows: RepRow[]): Record<string, string | number>[] {
  return rows.map((r) => ({
    Line: r.rep.line ?? '', Rep: r.rep.rep_name, 'Rep code': r.rep.rep_code ?? '', Box: r.rep.box ?? '', Manager: r.rep.manager ?? '',
    'Manager coachings': r.mgrVisits, 'Manager avg': r.mgrAvg === null ? NO_EVAL : Math.round(r.mgrAvg * 100) / 100,
    'Field Trainer coachings': r.ftVisits, 'Field Trainer avg': r.ftAvg === null ? NO_EVAL : Math.round(r.ftAvg * 100) / 100,
    Gap: r.gap === null ? '' : Math.round(r.gap * 100) / 100,
  }))
}
