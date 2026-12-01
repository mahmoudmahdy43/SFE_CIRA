import { Fragment, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Input, Skeleton } from '../../components/ui/misc'
import { EmptyState, ErrorState } from '../../components/app/states'
import { downloadCsv } from '../../lib/csv'
import { downloadXlsxGrids } from '../../lib/xlsxExport'
import { lastDayOf, rangeFileSlug } from '../../lib/dateRange'
import { fetchCoachingTrend, fetchFtPack } from '../../lib/api/coaching'
import { useAsync } from '../dashboard/useAsync'
import { monthName, monthsWithData } from './coachingMath'
import { CPAL } from './coverageMath'
import { ReportToolbar } from './ReportToolbar'
import type { ReportFilters } from './reportMath'
import { FIELD_TRAINER, NO_EVAL, buildPackSheets, csvRows, dataRows, filterRepRows, orderRows, repRows, type Pack } from './ftCoachingMath'

interface Props {
  month?: string
  lines: { id: number; name: string }[]
  filters: ReportFilters
  onFilters: (f: ReportFilters) => void
}

const fmt = (n: number | null) => (n === null ? NO_EVAL : n.toFixed(2))
const tone = (n: number | null) => (n === null ? undefined : n >= 4 ? CPAL.greenBody : n >= 3 ? '#FFF6D6' : CPAL.redBody)
const signed = (n: number | null) => (n === null ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(2)}`)

export function CoachingFtTab({ lines, filters, onFilters }: Props) {
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const monthsQ = useAsync('ft:months', () => fetchCoachingTrend('2000-01-01', '2100-01-01'))
  useEffect(() => {
    const ms = monthsQ.data ? monthsWithData(monthsQ.data) : []
    if (ms.length > 0) setPeriod((cur) => cur ?? { from: ms[ms.length - 1].month, to: ms[ms.length - 1].month })
  }, [monthsQ.data])

  const ready = period !== null
  const from = period?.from ?? ''
  const to = period?.to ?? ''
  const packQ = useAsync(ready ? `ft:pack:${from}:${to}` : 'ft:pack:pending', () => (ready ? fetchFtPack(from, to) : Promise.resolve(null)))
  const pack = packQ.data
  const loading = !ready || packQ.loading
  const error = monthsQ.error ?? packQ.error

  const lineName = filters.lineId === null ? null : lines.find((l) => l.id === filters.lineId)?.name ?? null
  const all = useMemo(() => (pack ? orderRows(repRows(pack)) : []), [pack])
  const managers = useMemo(() => [...new Set(all.filter((r) => lineName === null || r.rep.line === lineName).map((r) => r.rep.manager).filter((m): m is string => !!m))].sort(), [all, lineName])
  const manager = managers.includes(filters.manager) ? filters.manager : ''
  const rows = useMemo(() => filterRepRows(all, { line: lineName, manager, search: filters.search }), [all, lineName, manager, filters.search])
  const periodText = ready ? (from === to ? monthName(from) : `${monthName(from)} – ${monthName(to)}`) : '…'
  const fileName = `coaching-field-trainer-vs-manager-${ready ? rangeFileSlug(from, lastDayOf(to)) : ''}`
  const filteredPack = (): Pack | null => (pack ? { ...pack, reps: rows.map((r) => r.rep) } : null)

  const exportXlsx = () => { const p = filteredPack(); if (p) void downloadXlsxGrids(`${fileName}.xlsx`, buildPackSheets(p)) }
  const exportCsv = () => downloadCsv(`${fileName}.csv`, csvRows(rows))
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n })
  const both = rows.filter((r) => r.mgrAvg !== null && r.ftAvg !== null).length
  const noMgr = rows.filter((r) => r.mgrAvg === null).length

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-md border bg-white" style={{ borderColor: CPAL.navy }}>
        <div className="px-4 py-3 text-center">
          <h2 className="text-xl font-bold tracking-wide" style={{ color: CPAL.navy }}>COACHING — FIELD TRAINER vs MANAGER</h2>
          <p className="mt-0.5 text-sm italic" style={{ color: CPAL.grey }}>Skill scores of the Field Trainer ({FIELD_TRAINER}) next to the average of the rep's manager coachings in the same period</p>
        </div>
        <div className="px-4 py-1.5 text-center text-xs font-bold uppercase tracking-wide text-white" style={{ backgroundColor: CPAL.green }}>
          {periodText}{lineName ? `  ·  ${lineName}` : ''}{manager ? `  ·  ${manager}` : ''}
        </div>
      </div>

      <ReportToolbar
        lines={lines} filters={filters} onFilters={onFilters} managers={managers}
        columns={[]} hidden={new Set()} onToggleColumn={() => undefined}
        canExport={rows.length > 0} onXlsx={exportXlsx} onCsv={exportCsv}
        searchLabel="Search rep name, code or box" searchPlaceholder="Rep, code or box…"
      >
        <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          From
          <Input type="month" aria-label="From month" disabled={!ready} value={from.slice(0, 7)} className="h-9 w-40 text-foreground"
            onChange={(e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) setPeriod((p) => (p ? { from: `${e.target.value}-01`, to: p.to < `${e.target.value}-01` ? `${e.target.value}-01` : p.to } : p)) }} />
        </label>
        <label className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          To
          <Input type="month" aria-label="To month" disabled={!ready} value={to.slice(0, 7)} className="h-9 w-40 text-foreground"
            onChange={(e) => { if (/^\d{4}-\d{2}$/.test(e.target.value)) setPeriod((p) => (p ? { from: p.from > `${e.target.value}-01` ? `${e.target.value}-01` : p.from, to: `${e.target.value}-01` } : p)) }} />
        </label>
      </ReportToolbar>

      {error ? (
        <div className="rounded-card border bg-card"><ErrorState message={error} onRetry={() => { monthsQ.reload(); packQ.reload() }} /></div>
      ) : loading ? (
        <Skeleton className="h-72" />
      ) : rows.length === 0 ? (
        <div className="rounded-card border bg-card"><EmptyState title="No coaching in this period" description="No rep has a coaching visit in the selected months (or the filters hide them)." /></div>
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {rows.length} reps with coaching · {both} with both evaluations · {noMgr} without a manager evaluation. Click a rep for the skills. The Excel file has a sheet per rep, a Summary and a flat Data sheet for PivotTables.
          </p>
          <div className="overflow-x-auto rounded-card border bg-card">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs font-bold uppercase text-white" style={{ backgroundColor: CPAL.slate }}>
                  {['', 'Line', 'Rep', 'Box', 'Manager', 'Mgr coachings', 'Manager avg', 'FT coachings', 'Field Trainer avg', 'Gap'].map((h, i) => <th key={i} className="px-2 py-2 text-left">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const k = r.rep.rep_key; const isOpen = open.has(k)
                  return (
                    <Fragment key={k}>
                      <tr className="cursor-pointer border-b hover:bg-muted/50" onClick={() => toggle(k)}>
                        <td className="px-2 py-1.5">{isOpen ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}</td>
                        <td className="px-2 py-1.5">{r.rep.line ?? ''}</td>
                        <td className="px-2 py-1.5 font-medium">{r.rep.rep_name}</td>
                        <td className="px-2 py-1.5">{r.rep.box ?? ''}</td>
                        <td className="px-2 py-1.5">{r.rep.manager ?? ''}</td>
                        <td className="tnum px-2 py-1.5 text-center">{r.mgrVisits}</td>
                        <td className="tnum px-2 py-1.5 text-center font-bold" style={{ backgroundColor: tone(r.mgrAvg) }}>{fmt(r.mgrAvg)}</td>
                        <td className="tnum px-2 py-1.5 text-center">{r.ftVisits}</td>
                        <td className="tnum px-2 py-1.5 text-center font-bold" style={{ backgroundColor: tone(r.ftAvg) }}>{fmt(r.ftAvg)}</td>
                        <td className="tnum px-2 py-1.5 text-center font-bold" style={{ color: r.gap === null ? undefined : r.gap >= 0 ? CPAL.green : CPAL.red }}>{signed(r.gap)}</td>
                      </tr>
                      {isOpen && pack && <SkillRows pack={pack} repKey={k} />}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}

function SkillRows({ pack, repKey }: { pack: Pack; repKey: string }) {
  const data = useMemo(() => dataRows({ ...pack, reps: pack.reps.filter((r) => r.rep_key === repKey) }), [pack, repKey])
  const avg = (code: string, role: string) => { const xs = data.filter((d) => d.skill_code === code && d.role === role).map((d) => d.score); return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length }
  return (
    <tr className="border-b bg-muted/30">
      <td />
      <td colSpan={9} className="px-2 py-2">
        <table className="w-full max-w-3xl text-sm">
          <thead><tr className="text-xs uppercase text-muted-foreground"><th className="px-2 text-left">Skill</th><th className="px-2">Manager (avg)</th><th className="px-2">Field Trainer (avg)</th><th className="px-2">Gap</th></tr></thead>
          <tbody>
            {pack.skills.map((s) => {
              const m = avg(s.code, 'Manager'); const f = avg(s.code, 'Field Trainer')
              return (
                <tr key={s.code} className="border-t">
                  <td className="px-2 py-1">{s.name}</td>
                  <td className="tnum px-2 py-1 text-center" style={{ backgroundColor: tone(m) }}>{fmt(m)}</td>
                  <td className="tnum px-2 py-1 text-center" style={{ backgroundColor: tone(f) }}>{fmt(f)}</td>
                  <td className="tnum px-2 py-1 text-center">{signed(m !== null && f !== null ? f - m : null)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </td>
    </tr>
  )
}
