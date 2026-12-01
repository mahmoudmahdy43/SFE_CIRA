import { useMemo } from 'react'
import { ProfileLink } from '../../components/app/ProfileLink'
import { EmptyState, ErrorState } from '../../components/app/states'
import { Skeleton } from '../../components/ui/misc'
import { useDateRange } from '../../context/DateRangeContext'
import { downloadCsv } from '../../lib/csv'
import { fetchVisitsStatistics } from '../../lib/api/reports'
import { downloadXlsx } from '../../lib/xlsxExport'
import { useAsync } from '../dashboard/useAsync'
import { ReportToolbar } from './ReportToolbar'
import { filterRows, managerOptions, type ReportFilters } from './reportMath'
import { SHIFT_NAME, buildColumns, buildLayout, cellOf, exportRows, fmtStat, statsFileName } from './visitsStatsMath'

const NO_HIDDEN = new Set<string>()
const BLOCK_FILL = { am: '#FFE699', pm: '#C6E0B4', ph: '#BDD7EE' } as const
const HEAD = '#DDE6F5'
const SCREEN = buildColumns().filter((c) => c.show)
/** Shift label above each run of consecutive columns of the same shift (visits of AM, PM, PH, then days of AM, PM, PH). */
const RUNS = SCREEN.reduce<{ block: Exclude<(typeof SCREEN)[number]['block'], ''>; span: number }[]>((out, c) => {
  if (c.block === '') return out
  const last = out[out.length - 1]
  if (last && last.block === c.block) last.span++
  else out.push({ block: c.block, span: 1 })
  return out
}, [])

/** Reports → Visits Statistics: follows the global From / To range; managers carry their team's totals with the reps underneath. */
export function VisitsStatisticsTab({ lines, filters, onFilters }: {
  month?: string
  lines: { id: number; name: string }[]
  filters: ReportFilters
  onFilters: (f: ReportFilters) => void
}) {
  const dr = useDateRange()
  const data = useAsync(`report:visits-statistics:${dr.from}:${dr.to}`, () => fetchVisitsStatistics(dr.from, dr.to))
  const all = data.data
  const managers = useMemo(() => managerOptions(all ?? [], filters.lineId), [all, filters.lineId])
  const effective = managers.includes(filters.manager) ? filters : { ...filters, manager: '' }
  const filtered = useMemo(() => filterRows(all ?? [], effective), [all, effective.lineId, effective.manager, effective.search]) // eslint-disable-line react-hooks/exhaustive-deps
  const layout = useMemo(() => buildLayout(filtered), [filtered])
  const name = statsFileName(dr.from, dr.to)
  const records = () => exportRows(layout)

  return (
    <div className="space-y-3">
      <ReportToolbar
        lines={lines} filters={effective} onFilters={onFilters} managers={managers}
        columns={[]} hidden={NO_HIDDEN} onToggleColumn={() => undefined}
        canExport={filtered.length > 0}
        onXlsx={() => void downloadXlsx(`${name}.xlsx`, 'Visits Statistics', records())}
        onCsv={() => downloadCsv(`${name}.csv`, records())}
      />
      <p className="text-xs text-muted-foreground">
        Visits are counted once (a double visit is one visit). Plan Accuracy = visits from the plan ÷ all visits. Call Rate = Visits ÷ (Actual Field Days + Missing Days).
        PH = pharmacy: each open shift counts half a day (OW / Activity / leave in one shift or a closed Thursday PM = half a day; a full closed day = 0). The Excel file adds Achieved, Direct, Single, Double, Vac., OW and Act.
      </p>
      {data.error ? (
        <div className="rounded-card border bg-card"><ErrorState message={data.error} onRetry={data.reload} /></div>
      ) : data.loading ? (
        <div className="space-y-2" aria-busy="true">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
      ) : (
        <div className="overflow-hidden rounded-card border bg-card">
          <div className="px-4 py-2 text-sm font-bold" style={{ background: '#C6E0B4' }}>Visits Statistics Report — {dr.from} → {dr.to}</div>
          <div className="max-h-[68vh] min-h-[320px] overflow-auto">
            <table className="w-full border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th colSpan={SCREEN.filter((c) => c.block === '').length} className="sticky top-0 z-20 h-7 border-b border-r" style={{ background: HEAD }} />
                  {RUNS.map((r, i) => (
                    <th key={`${r.block}${i}`} colSpan={r.span} className="sticky top-0 z-20 h-7 border-b border-r px-2 py-1 text-center text-xs font-bold" style={{ background: BLOCK_FILL[r.block] }}>{SHIFT_NAME[r.block]}</th>
                  ))}
                </tr>
                <tr>
                  {SCREEN.map((c) => (
                    <th key={c.id} className="sticky top-7 z-20 whitespace-normal border-b border-r px-2 py-2 text-center text-xs font-bold" style={{ background: c.block === '' ? HEAD : BLOCK_FILL[c.block] }}>{c.header.replace(/ (AM|PM|PH)$/, '')}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {layout.map((l) => {
                  const strong = l.kind !== 'rep'
                  return (
                    <tr key={l.key} className={strong ? 'font-bold' : ''} style={{ background: l.kind === 'total' ? '#C6E0B4' : l.kind === 'manager' ? HEAD : '#FFFFFF', color: '#111' }}>
                      {SCREEN.map((c) => {
                        const v = cellOf(c, l)
                        return (
                          <td key={c.id} className={`border-b border-r px-2 py-1.5 ${c.kind === 'text' ? 'whitespace-nowrap text-left' : 'tnum text-center'} ${c.id === 'md' && l.kind === 'rep' ? 'pl-5' : ''}`}>
                            {c.id === 'md' && l.kind === 'rep' && l.rep ? <ProfileLink type="rep" id={l.rep.rep_id}>{l.rep.rep_name ?? ''}</ProfileLink>
                              : c.id === 'md' && l.kind === 'manager' ? <ProfileLink type="manager" id={l.manager_id}>{l.label}</ProfileLink>
                              : fmtStat(c.kind, v)}
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {filtered.length === 0 && (
              <EmptyState
                title={all && all.length === 0 ? `No data for ${dr.from} → ${dr.to}` : 'No reps match the filters'}
                description={all && all.length === 0 ? 'Upload the visits and refresh the month, then pick the period again.' : 'Clear the search or choose another line / manager.'}
              />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
