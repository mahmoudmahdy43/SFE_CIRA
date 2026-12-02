import { useRef, useState } from 'react'
import { CloudDownload, Loader2 } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { Input, Progress } from '../../../components/ui/misc'
import { addDaysIso, todayIso } from '../../../lib/norm'
import { CRM_LINES, validRange } from './crmPlan'
import { fetchCrmIds, type IdsOutcome } from './crmIds'
import { pullFromCrm } from './crmPull'

/** "Pull from CRM": fetches the Territory visits (+ GPS) reports through the crm-pull Edge Function and hands them to the wizard as files. */
export default function CrmPullPanel({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [lines, setLines] = useState<number[]>([1, 2, 3])
  const [from, setFrom] = useState(addDaysIso(todayIso(), -7))
  const [to, setTo] = useState(addDaysIso(todayIso(), -1))
  const [withGps, setWithGps] = useState(true)
  const [gpsOnly, setGpsOnly] = useState(false)
  const [withInactive, setWithInactive] = useState(true)
  const [note, setNote] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<{ done: number; total: number; label: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ label: string; error: string }[]>([])
  const abort = useRef<AbortController | null>(null)
  const [onlyUnlinked, setOnlyUnlinked] = useState(true)
  const [idsBusy, setIdsBusy] = useState(false)
  const [idsProg, setIdsProg] = useState<{ done: number; total: number; phase: string } | null>(null)
  const [idsOut, setIdsOut] = useState<IdsOutcome | null>(null)
  const [idsError, setIdsError] = useState<string | null>(null)

  const runIds = async () => {
    setIdsError(null); setIdsOut(null); setIdsBusy(true)
    abort.current = new AbortController()
    try {
      setIdsOut(await fetchCrmIds(from, to, onlyUnlinked, setIdsProg, abort.current.signal))
    } catch (e) {
      setIdsError(e instanceof Error ? e.message : 'Fetching IDs failed')
    } finally {
      setIdsBusy(false); setIdsProg(null)
    }
  }

  const problem = lines.length === 0 ? 'Pick at least one line.' : validRange(from, to)

  const run = async () => {
    setError(null); setFailed([]); setNote(null); setBusy(true)
    abort.current = new AbortController()
    try {
      const out = await pullFromCrm(lines, from, to, withGps, setProg, abort.current.signal, gpsOnly, withInactive)
      setFailed(out.failed)
      if (out.inactive) {
        const n = Object.values(out.inactive).reduce((a, b) => a + b, 0)
        setNote(n === 0 ? 'No resigned / inactive employees were found in the CRM employee list, so only the team reports were pulled. If visits of resigned reps are still missing, tell me.' : `Also pulled ${n} resigned / inactive employee(s) one by one (${Object.entries(out.inactive).map(([l, c]) => `CIRA ${l}: ${c}`).join(', ')}).`)
        setNote((x) => `${x ?? ''} Employee lists by status → ${Object.entries(out.listSizes ?? {}).map(([l, v]) => `CIRA ${l} [${v}]`).join('; ')}.`)
      }
      if (out.files.length === 0) setError('The CRM returned nothing. Check the credentials secret and the dates.')
      else onFiles(out.files)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pull failed')
    } finally {
      setBusy(false); setProg(null)
    }
  }

  return (
    <div className="mt-5 rounded-card border p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><CloudDownload className="h-4 w-4" aria-hidden /> Pull from CRM</h3>
      <p className="mt-1 text-xs text-muted-foreground">Reads the reports straight from the CRM (read only) and opens them in the preview below, exactly like dropped files. Nothing is loaded until you confirm there.</p>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <fieldset className="flex gap-3 text-sm">
          <legend className="sr-only">Lines</legend>
          {CRM_LINES.map((l) => (
            <label key={l.line} className="flex items-center gap-1.5">
              <input type="checkbox" checked={lines.includes(l.line)} disabled={busy} onChange={(e) => setLines(e.target.checked ? [...lines, l.line] : lines.filter((x) => x !== l.line))} /> {l.label}
            </label>
          ))}
        </fieldset>
        <label className="text-xs">From <Input type="date" value={from} disabled={busy} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-40" /></label>
        <label className="text-xs">To <Input type="date" value={to} disabled={busy} onChange={(e) => setTo(e.target.value)} className="mt-1 w-40" /></label>
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={withGps || gpsOnly} disabled={busy || gpsOnly} onChange={(e) => setWithGps(e.target.checked)} /> Include GPS</label>
        <label className="flex items-center gap-1.5 text-sm" title="Only the GPS reports: adds coordinates to visits that are already loaded (clinics and pharmacies), without touching the visits"><input type="checkbox" checked={gpsOnly} disabled={busy} onChange={(e) => setGpsOnly(e.target.checked)} /> GPS only</label>
        <label className="flex items-center gap-1.5 text-sm" title="The CRM team report leaves out resigned / inactive employees, so their visits (and the Double visits of their managers and Field Trainers) would be missing"><input type="checkbox" checked={withInactive} disabled={busy} onChange={(e) => setWithInactive(e.target.checked)} /> Include resigned reps</label>
        <Button onClick={() => void run()} disabled={busy || problem !== null}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CloudDownload className="h-4 w-4" aria-hidden />} Pull</Button>
        {busy && <Button variant="outline" onClick={() => abort.current?.abort()}>Cancel</Button>}
      </div>
      {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
      {problem && !busy && <p className="mt-2 text-xs text-muted-foreground">{problem}</p>}
      {busy && prog && (
        <div className="mt-3" aria-busy="true">
          <Progress label="CRM pull progress" value={prog.total > 0 ? prog.done / prog.total : 0.05} />
          <p className="tnum mt-1 text-xs text-muted-foreground">{prog.label} ({prog.done} / {prog.total})</p>
        </div>
      )}
      {error && <div role="alert" className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{error}</div>}
      {failed.length > 0 && (
        <ul className="mt-3 list-disc pl-5 text-xs text-warning">
          {failed.map((f) => <li key={f.label}>{f.label}: {f.error}</li>)}
        </ul>
      )}

      <div className="mt-5 border-t pt-4">
        <h3 className="text-sm font-semibold">Account ID / Doctor ID from the CRM</h3>
        <p className="mt-1 text-xs text-muted-foreground">Uses the dates above. Reads each visit's detail page (read only) and links the visit by ID, so it no longer depends on names. Load the visits first. Safe to repeat: it continues with what is missing.</p>
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={onlyUnlinked} disabled={idsBusy || busy} onChange={(e) => setOnlyUnlinked(e.target.checked)} /> Only visits that are not linked yet</label>
          <Button onClick={() => void runIds()} disabled={idsBusy || busy || validRange(from, to) !== null}>{idsBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CloudDownload className="h-4 w-4" aria-hidden />} Fetch IDs</Button>
          {idsBusy && <Button variant="outline" onClick={() => abort.current?.abort()}>Cancel</Button>}
        </div>
        {idsBusy && idsProg && (
          <div className="mt-3" aria-busy="true">
            <Progress label="CRM IDs progress" value={idsProg.total > 0 ? idsProg.done / idsProg.total : 0.05} />
            <p className="tnum mt-1 text-xs text-muted-foreground">{idsProg.phase} ({idsProg.done} / {idsProg.total})</p>
          </div>
        )}
        {idsError && <div role="alert" className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{idsError}</div>}
        {idsOut && (
          <p className="tnum mt-3 text-sm" role="status">
            {idsOut.pending.toLocaleString()} visits needed IDs: {idsOut.read.toLocaleString()} read, {idsOut.rowsLinked.toLocaleString()} visit rows linked
            {idsOut.withoutIds > 0 && `, ${idsOut.withoutIds} had no IDs on the CRM page`}
            {idsOut.notInDoctors > 0 && `, ${idsOut.notInDoctors} IDs are not in the doctors table (not in any uploaded list)`}
            {idsOut.failed > 0 && `, ${idsOut.failed} failed (${idsOut.firstError})`}.
          </p>
        )}
      </div>
    </div>
  )
}
