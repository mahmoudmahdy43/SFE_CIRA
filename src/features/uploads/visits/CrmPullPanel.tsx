import { useRef, useState } from 'react'
import { CloudDownload, Loader2 } from 'lucide-react'
import { Button } from '../../../components/ui/button'
import { Input, Progress } from '../../../components/ui/misc'
import { addDaysIso, todayIso } from '../../../lib/norm'
import { CRM_LINES, validRange } from './crmPlan'
import { pullFromCrm } from './crmPull'

/** "Pull from CRM": fetches the Territory visits (+ GPS) reports through the crm-pull Edge Function and hands them to the wizard as files. */
export default function CrmPullPanel({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [lines, setLines] = useState<number[]>([1, 2, 3])
  const [from, setFrom] = useState(addDaysIso(todayIso(), -7))
  const [to, setTo] = useState(addDaysIso(todayIso(), -1))
  const [withGps, setWithGps] = useState(true)
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<{ done: number; total: number; label: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [failed, setFailed] = useState<{ label: string; error: string }[]>([])
  const abort = useRef<AbortController | null>(null)

  const problem = lines.length === 0 ? 'Pick at least one line.' : validRange(from, to)

  const run = async () => {
    setError(null); setFailed([]); setBusy(true)
    abort.current = new AbortController()
    try {
      const out = await pullFromCrm(lines, from, to, withGps, setProg, abort.current.signal)
      setFailed(out.failed)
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
        <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={withGps} disabled={busy} onChange={(e) => setWithGps(e.target.checked)} /> Include GPS</label>
        <Button onClick={() => void run()} disabled={busy || problem !== null}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CloudDownload className="h-4 w-4" aria-hidden />} Pull</Button>
        {busy && <Button variant="outline" onClick={() => abort.current?.abort()}>Cancel</Button>}
      </div>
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
    </div>
  )
}
