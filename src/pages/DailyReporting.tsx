import { useMemo, useRef, useState, type DragEvent } from 'react'
import { format, parseISO } from 'date-fns'
import { AlertTriangle, CloudDownload, Copy, Download, Loader2, FileSpreadsheet, ListChecks, Plus, Trash2, Upload, X } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState, PageHeader } from '../components/app/states'
import { Button } from '../components/ui/button'
import { Card, Input } from '../components/ui/misc'
import { Dialog, DialogContent, DialogTrigger } from '../components/ui/overlay'
import { buildDailyEmail } from '../features/daily/dailyEmail'
import { downloadDailyWorkbook } from '../features/daily/dailyExport'
import { pullSopFromCrm } from '../features/daily/crmSop'
import {
  NOT_IN_SYSTEM, NO_AM, NO_PHARMACY, PHARMACY_LINE, cardDefs, buildPharmacyLineRows, lineName, STATUS_COLORS, buildLineRows, commentKey, computeCards, defaultComment, detectFile, flagConflicts, fmtNum, normName, parseReportRows, unseenProspection, yesterdayIso,
  type DailyRow, type FileRep, type ParsedFile, type Shift,
} from '../features/daily/dailyMath'
import { useAsync } from '../features/dashboard/useAsync'
import { fetchDailyReps, fetchProspection, saveProspection } from '../lib/api/daily'
import { cn } from '../lib/utils'

const LINES = [1, 2, 3] as const
const ALL_LINES = [...LINES, PHARMACY_LINE]
const LOGO = `${import.meta.env.BASE_URL}assets/cira-logo.png`
const GREEN = '#1B5E42'
const SELECT = 'h-8 rounded-control border bg-card px-2 text-sm text-foreground'

/** auto = type / line still as detected (not set by hand); needsChoice = the type could not be decided. */
interface LoadedFile { id: number; name: string; shift: Shift | null; line: number | null; parsed: ParsedFile; auto: boolean; needsChoice: boolean }
let nextId = 1

async function readFile(file: File): Promise<LoadedFile> {
  const XLSX = await import('xlsx')
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
  const ws = wb.Sheets['sheet1'] ?? wb.Sheets[wb.SheetNames[0]]
  const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' })
  const parsed = parseReportRows(rows, file.name)
  const d = detectFile(file.name, parsed)
  return { id: nextId++, name: file.name, shift: d.shift, line: d.line, parsed, auto: true, needsChoice: d.needsChoice }
}

const merge = (files: LoadedFile[]): FileRep[] => files.flatMap((f) => f.parsed.reps)

/** "loaded (N reps)" or "missing" for the PM / Pharmacy / AM file of one line. */
const fileStatus = (files: LoadedFile[], line: number, shift: Shift): string => {
  const f = files.filter((x) => x.line === line && x.shift === shift)
  return f.length === 0 ? 'missing' : `loaded (${f.reduce((a, x) => a + x.parsed.reps.length, 0)} reps)`
}

/** null = nothing typed yet (an empty string means the comment was cleared on purpose). */
const readComment = (k: string): string | null => {
  try { return localStorage.getItem(k) } catch { return null }
}

/* ------------------------------ Prospection Phase list ------------------------------ */
function ProspectionDialog({ saved, suggestions, unseen, onSaved }: {
  saved: string[]; suggestions: string[]; unseen: number; onSaved: (names: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string[]>(saved)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const add = () => {
    const name = text.replace(/\s+/g, ' ').trim()
    if (name === '') return
    if (!draft.some((d) => normName(d) === normName(name))) setDraft((cur) => [...cur, name])
    setText('')
  }
  const save = async () => {
    setBusy(true)
    try {
      const n = await saveProspection(draft)
      onSaved(draft)
      toast.success(`Prospection Phase list saved: ${n} name${n === 1 ? '' : 's'}`)
      setOpen(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Save failed')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (o) { setDraft(saved); setText('') } }}>
      <DialogTrigger asChild>
        <Button><ListChecks className="h-4 w-4" aria-hidden /> Prospection Phase list ({saved.length})</Button>
      </DialogTrigger>
      <DialogContent title="Prospection Phase list" description="These reps always show as Reported Day with the comment Prospection Phase. The list is saved once and applies to every day.">
        <div className="mt-4 flex gap-2">
          <Input list="daily-prospection-names" value={text} placeholder="Rep name" aria-label="Rep name" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
          <datalist id="daily-prospection-names">{suggestions.map((n) => <option key={n} value={n} />)}</datalist>
          <Button onClick={add} disabled={text.trim() === ''}><Plus className="h-4 w-4" aria-hidden /> Add</Button>
        </div>
        <ul className="mt-3 max-h-64 divide-y overflow-y-auto rounded-control border text-sm">
          {draft.length === 0 && <li className="px-3 py-3 text-muted-foreground">The list is empty.</li>}
          {draft.map((n) => (
            <li key={normName(n)} className="flex items-center justify-between gap-2 px-3 py-1.5">
              {n}
              <button aria-label={`Remove ${n}`} className="rounded-control p-1 text-muted-foreground hover:bg-muted" onClick={() => setDraft((cur) => cur.filter((d) => d !== n))}><X className="h-4 w-4" aria-hidden /></button>
            </li>
          ))}
        </ul>
        {unseen > 0 && <p className="mt-2 text-xs text-muted-foreground">{unseen} name{unseen === 1 ? '' : 's'} in the saved list {unseen === 1 ? 'is' : 'are'} not in today's files.</p>}
        <div className="mt-4 flex justify-end">
          <Button variant="primary" onClick={() => void save()} disabled={busy}>Save</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------ upload ------------------------------ */
function UploadZone({ files, onFiles, onChange, onRemove }: {
  files: LoadedFile[]
  onFiles: (f: File[]) => void
  onChange: (id: number, patch: Partial<Pick<LoadedFile, 'shift' | 'line'>>) => void
  onRemove: (id: number) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    onFiles([...e.dataTransfer.files])
  }
  return (
    <Card className="p-4">
      <div
        onDragOver={(e) => { e.preventDefault(); setOver(true) }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
        className={cn('flex cursor-pointer flex-col items-center justify-center gap-1 rounded-card border-2 border-dashed px-4 py-6 text-center', over && 'border-primary bg-muted')}
        onClick={() => input.current?.click()}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
      >
        <Upload className="h-5 w-5 text-muted-foreground" aria-hidden />
        <p className="text-sm font-medium">Drop the CRM Daily Report files here, or click to choose</p>
        <p className="text-xs text-muted-foreground">PM, Pharmacy and AM files for CIRA 1, 2 and 3 (only the Missing Days column is read from the AM file), plus the Pharmacy Line file; the line is detected from the content. Name the AM file with "AM" or choose its type by hand. Nothing is uploaded — files are read in this browser only.</p>
        <input ref={input} type="file" multiple accept=".xlsx,.xls" className="hidden" onChange={(e) => { onFiles([...(e.target.files ?? [])]); e.target.value = '' }} />
      </div>
      {files.length > 0 && (
        <ul className="mt-3 divide-y text-sm">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-2 py-2">
              <FileSpreadsheet className="h-4 w-4 text-muted-foreground" aria-hidden />
              <span className="min-w-0 flex-1 truncate" title={f.name}>{f.name}</span>
              <span className="text-xs text-muted-foreground">{f.parsed.reps.length} reps</span>
              {f.needsChoice && f.shift === null && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">Needs a choice</span>}
              <select aria-label={`Line of ${f.name}`} className={cn(SELECT, f.line === null && 'border-destructive')} value={f.line ?? ''} onChange={(e) => { const l = e.target.value ? Number(e.target.value) : null; onChange(f.id, l === PHARMACY_LINE ? { line: l, shift: 'PHARMA' } : { line: l }) }}>
                <option value="">Line?</option>
                {ALL_LINES.map((l) => <option key={l} value={l}>{lineName(l)}</option>)}
              </select>
              <select aria-label={`Type of ${f.name}`} className={cn(SELECT, f.shift === null && 'border-destructive')} value={f.shift ?? ''} disabled={f.line === PHARMACY_LINE} onChange={(e) => onChange(f.id, { shift: (e.target.value || null) as Shift | null })}>
                <option value="">Type?</option>
                <option value="PM">PM</option>
                <option value="PHARMA">Pharmacy</option>
                <option value="AM">AM</option>
              </select>
              <Button variant="ghost" size="sm" aria-label={`Remove ${f.name}`} onClick={() => onRemove(f.id)}><Trash2 className="h-4 w-4" aria-hidden /></Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

/* ------------------------------ one line ------------------------------ */
function StatCard({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex h-28 flex-col">
      <div className="flex h-[26px] items-center justify-center px-1 text-center text-[10px] font-bold leading-none text-white" style={{ background: color }}>{label}</div>
      <div className={cn('tnum mt-[3px] flex flex-1 items-center justify-center rounded-xl border border-[#ddd] bg-white px-1 text-center font-bold shadow-[3px_3px_0_#b0b0b0]', value.length > 5 ? 'text-sm' : 'text-2xl')}>{value}</div>
    </div>
  )
}

function LineView({ line, date, rows, comment, setComment }: {
  line: number; date: string; rows: DailyRow[]
  comment: (k: string, r: DailyRow) => string; setComment: (k: string, v: string) => void
}) {
  const c = computeCards(rows)
  const missing = rows.filter((r) => !r.inSystem).length
  const pharmaOnly = line === PHARMACY_LINE
  return (
    <div>
      <div className="flex h-[90px] items-center gap-3 rounded-2xl px-[14px] text-white" style={{ background: GREEN }}>
        <img src={LOGO} alt="" className="h-[70px] w-[70px] shrink-0 rounded-xl bg-white object-contain p-[5px]" />
        <h2 className="flex flex-1 items-center justify-center text-center text-lg font-bold">{lineName(line).toUpperCase()} - MEDICAL REP DAILY PERFORMANCE</h2>
        <div className="shrink-0 text-center">
          <div className="text-[10px] font-bold">Date</div>
          <div className="border-2 border-black bg-white px-3 py-1 text-sm text-black">{format(parseISO(date), 'EEEE, MMMM d, yyyy')}</div>
        </div>
      </div>
      <div className={'grid grid-cols-2 gap-[10px] bg-[#C5E0B3] py-4 sm:grid-cols-3 ' + (pharmaOnly ? 'lg:grid-cols-8' : 'lg:grid-cols-9')}>
        {cardDefs(c, line).map((k) => <StatCard key={k.label} label={k.label} value={k.value} color={`#${k.color}`} />)}
      </div>
      {missing > 0 && (
        <p className="my-3 flex items-center gap-2 rounded-control border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> {missing} rep{missing === 1 ? '' : 's'} in the files {missing === 1 ? 'is' : 'are'} not in the system{pharmaOnly ? '' : ' (District Manager shown as Unassigned)'}.
        </p>
      )}
      <div className="overflow-x-auto rounded-card border-2 border-black bg-card">
        <table className="w-full min-w-[960px] border-collapse text-sm">
          <thead>
            <tr className="text-white" style={{ background: GREEN }}>
              {['District Manager', 'Medical Rep', 'Status', 'Reporting Status', 'AM Missing Day', 'PM Visits', 'Pharmacy Visits', 'Vacations', 'Office Work', 'Activities', 'Comment'].filter((h) => !pharmaOnly || (h !== 'PM Visits' && h !== 'District Manager' && h !== 'AM Missing Day')).map((h) => (
                <th key={h} className="border border-black px-2 py-1.5 text-center font-normal">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const first = i === 0 || rows[i - 1].districtManager !== r.districtManager
              const col = STATUS_COLORS[r.reporting]
              const tint = r.reporting === 'Reported Day' ? undefined : { background: `#${col.bg}`, color: `#${col.fg}` }
              const cell = cn('border border-black/60 px-2 py-1', first && 'border-t-2 border-t-black')
              const num = cn(cell, 'tnum text-center')
              return (
                <tr key={r.key} style={tint}>
                  {!pharmaOnly && <td className={cell}>{r.districtManager}</td>}
                  <td className={cell}>{r.rep}{r.prospection && <span className="ml-2 rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 ring-1 ring-emerald-300">Prospection</span>}</td>
                  <td className={cn(cell, 'text-center')}>
                    {r.inSystem
                      ? <><span aria-hidden style={{ color: r.reporting === 'Follow Up Required' ? '#ED7D31' : '#000' }}>●</span> {r.status}</>
                      : <span className="inline-flex items-center gap-1 font-medium"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />{NOT_IN_SYSTEM}</span>}
                  </td>
                  <td className={cn(cell, 'text-center')} style={{ background: `#${col.bg}`, color: `#${col.fg}` }}>{r.reporting}</td>
                  {!pharmaOnly && <td className={num}>{r.amMissing === null ? <span className="text-xs">{NO_AM}</span> : fmtNum(r.amMissing)}</td>}
                  {!pharmaOnly && <td className={num}>{fmtNum(r.pm)}</td>}
                  <td className={num}>{r.pharmacy === null ? <span className="text-xs">{NO_PHARMACY}</span> : fmtNum(r.pharmacy)}</td>
                  <td className={num}>{fmtNum(r.vacations)}</td>
                  <td className={num}>{fmtNum(r.office)}</td>
                  <td className={num}>{fmtNum(r.activities)}</td>
                  <td className={cn(cell, 'p-0')}>
                    <input
                      aria-label={`Comment for ${r.rep}`}
                      value={comment(commentKey(date, line, r.norm), r)}
                      onChange={(e) => setComment(commentKey(date, line, r.norm), e.target.value)}
                      className="h-full w-full min-w-[180px] bg-transparent px-2 py-1 outline-none focus:bg-white/70"
                      style={{ color: 'inherit' }}
                    />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}

/* ------------------------------ page ------------------------------ */
export default function DailyReporting() {
  const [date, setDate] = useState(yesterdayIso)
  const [files, setFiles] = useState<LoadedFile[]>([])
  const [line, setLine] = useState<number>(1)
  const [edited, setEdited] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState<{ id: number; message: string }[]>([])

  const month = `${date.slice(0, 7)}-01`
  const reps = useAsync(`daily:reps:${month}`, () => fetchDailyReps(month))
  const prosLoad = useAsync('daily:prospection', fetchProspection)
  const [prosSaved, setProsSaved] = useState<string[] | null>(null)
  const prosNames = useMemo(() => prosSaved ?? (prosLoad.data ?? []).map((p) => p.rep_name), [prosSaved, prosLoad.data])
  const prosSet = useMemo(() => new Set(prosNames.map(normName)), [prosNames])

  const [pull, setPull] = useState<{ done: number; total: number; label: string } | null>(null)
  const pullCrm = async () => {
    setPull({ done: 0, total: 1, label: '' })
    try {
      const out = await pullSopFromCrm(date, (done, total, label) => setPull({ done, total, label }))
      if (out.files.length === 0) throw new Error(out.failed[0]?.error ?? 'The CRM returned nothing.')
      setFiles([]); setErrors([])
      await addFiles(out.files)
      if (out.failed.length > 0) setErrors((cur) => [...cur, { id: nextId++, message: `Not pulled: ${out.failed.map((f) => `${f.label} (${f.error})`).join(', ')}` }])
      else toast.success(`Pulled ${out.files.length} reports from the CRM for ${date}`)
    } catch (e) {
      setErrors((cur) => [...cur, { id: nextId++, message: `CRM pull failed: ${e instanceof Error ? e.message : 'unknown error'}` }])
    } finally { setPull(null) }
  }

  const addFiles = async (list: File[]) => {
    for (const f of list) {
      try {
        const loaded = await readFile(f)
        setFiles((cur) => flagConflicts([...cur, loaded]))
      } catch (e) {
        // a file that cannot be read stays visible until dismissed: never dropped silently
        setErrors((cur) => [...cur, { id: nextId++, message: e instanceof Error && e.message.startsWith(f.name) ? e.message : `${f.name}: ${e instanceof Error ? e.message : 'could not be read'}` }])
      }
    }
  }

  const byLine = useMemo(() => {
    const out = new Map<number, DailyRow[]>()
    for (const l of LINES) {
      const pick = (s: Shift) => merge(files.filter((f) => f.line === l && f.shift === s))
      const pm = pick('PM'), ph = pick('PHARMA'), am = pick('AM')
      const hasPh = files.some((f) => f.line === l && f.shift === 'PHARMA')
      const hasAm = files.some((f) => f.line === l && f.shift === 'AM')
      if (pm.length + ph.length > 0) out.set(l, buildLineRows(l, pm, hasPh ? ph : null, reps.data ?? [], prosSet, hasAm ? am : null))
    }
    const pharmaLine = merge(files.filter((f) => f.line === PHARMACY_LINE))
    if (pharmaLine.length > 0) out.set(PHARMACY_LINE, buildPharmacyLineRows(pharmaLine, reps.data ?? [], prosSet))
    return out
  }, [files, reps.data, prosSet])

  const comment = (k: string, r: DailyRow) => edited[k] ?? readComment(k) ?? defaultComment(r)
  const setComment = (k: string, v: string) => {
    setEdited((cur) => ({ ...cur, [k]: v }))
    try { localStorage.setItem(k, v) } catch { /* storage unavailable: kept in memory only */ }
  }

  const copyEmail = async () => {
    const lines = LINES.map((l) => ({ line: l, rows: byLine.get(l) ?? null }))
    const mail = buildDailyEmail(date, lines)
    try {
      const blob = (t: string, type: string) => new Blob([t], { type })
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': blob(mail.html, 'text/html'), 'text/plain': blob(mail.text, 'text/plain') })])
      const missing = lines.filter((l) => l.rows === null).map((l) => `CIRA ${l.line}`)
      if (missing.length > 0) toast.warning(`E-mail copied, but there are no files for ${missing.join(', ')}`)
      else toast.success('E-mail copied. Paste it into your message.')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Copy failed')
    }
  }

  const download = async () => {
    setBusy(true)
    try {
      const sheets = ALL_LINES.filter((l) => l !== PHARMACY_LINE || byLine.has(l)).map((l) => {
        const rows = byLine.get(l) ?? []
        return { line: l, rows, comments: Object.fromEntries(rows.map((r) => [r.key, comment(commentKey(date, l, r.norm), r)])) }
      })
      await downloadDailyWorkbook(date, sheets, LOGO)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Export failed')
    } finally {
      setBusy(false)
    }
  }

  const allRows = [...byLine.values()].flat()
  const unseen = files.length === 0 ? 0 : unseenProspection(prosNames, allRows).length
  const suggestions = useMemo(() => [...new Set([...files.flatMap((f) => f.parsed.reps.map((r) => r.name)), ...(reps.data ?? []).map((r) => r.rep_name)])].sort(), [files, reps.data])
  const unrecognised = files.filter((f) => f.line === null || f.shift === null).length
  const rows = byLine.get(line)

  return (
    <div className="space-y-4">
      <PageHeader
        title="Daily Reporting"
        description="Daily rep performance per line, built in this browser from the CRM Daily Report files. Nothing is stored in the database."
        actions={
          <>
            <label className="flex items-center gap-2 text-sm">
              Date
              <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 rounded-control border bg-card px-2 text-sm" />
            </label>
            <Button variant="outline" onClick={() => void pullCrm()} disabled={pull !== null} title="Reads the Period Call Rate report of the chosen date for every line (PM, AM, Pharmacy) and the Pharmacy Line, straight from the CRM (read only)">{pull ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CloudDownload className="h-4 w-4" aria-hidden />} {pull ? `${Math.min(pull.done + 1, pull.total)}/${pull.total} ${pull.label}` : 'Pull from CRM'}</Button>
            <ProspectionDialog saved={prosNames} suggestions={suggestions} unseen={unseen} onSaved={setProsSaved} />
            <Button onClick={() => void copyEmail()} disabled={!LINES.some((l) => byLine.has(l)) || reps.loading}><Copy className="h-4 w-4" aria-hidden /> Copy Email</Button>
            <Button onClick={() => void download()} disabled={busy || byLine.size === 0}><Download className="h-4 w-4" aria-hidden /> Download Excel</Button>
          </>
        }
      />
      <UploadZone
        files={files}
        onFiles={(f) => void addFiles(f)}
        onChange={(id, patch) => setFiles((cur) => cur.map((f) => (f.id === id ? { ...f, ...patch, auto: false, needsChoice: false } : f)))}
        onRemove={(id) => setFiles((cur) => cur.filter((f) => f.id !== id))}
      />
      {errors.map((e) => (
        <p key={e.id} role="alert" className="flex items-start gap-2 rounded-control border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <span className="flex-1">{e.message}</span>
          <button aria-label="Dismiss" onClick={() => setErrors((cur) => cur.filter((x) => x.id !== e.id))}><X className="h-4 w-4" aria-hidden /></button>
        </p>
      ))}
      {unrecognised > 0 && <p className="text-sm text-destructive">{unrecognised} file{unrecognised === 1 ? '' : 's'} could not be identified — choose the line and type above.</p>}
      {prosLoad.error && <ErrorState className="py-4" title="Could not load the Prospection Phase list" message={prosLoad.error} onRetry={prosLoad.reload} />}
      {reps.error && <ErrorState className="py-4" title="Could not load the reps from the system" message={`${reps.error} — every rep will show as Not in system.`} onRetry={reps.reload} />}

      <div role="tablist" className="flex gap-1">
        {ALL_LINES.map((l) => (
          <button
            key={l}
            role="tab"
            aria-selected={line === l}
            onClick={() => setLine(l)}
            className={cn('rounded-control border px-4 py-1.5 text-sm font-medium', line === l ? 'border-transparent text-white' : 'bg-card hover:bg-muted')}
            style={line === l ? { background: GREEN } : undefined}
          >
            {lineName(l)}{byLine.has(l) ? '' : ' (no files)'}
          </button>
        ))}
      </div>
      {line !== PHARMACY_LINE && (
        <p className="text-sm text-muted-foreground" data-testid="line-status">
          PM file: {fileStatus(files, line, 'PM')} / Pharmacy file: {fileStatus(files, line, 'PHARMA')} / AM file: {fileStatus(files, line, 'AM')}
        </p>
      )}
      {rows ? (
        <LineView line={line} date={date} rows={rows} comment={comment} setComment={setComment} />
      ) : (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          {line === PHARMACY_LINE ? 'Upload the Pharmacy Line file to see its report.' : `Upload the PM and Pharmacy files for CIRA ${line} to see its report.`}
        </Card>
      )}
    </div>
  )
}
