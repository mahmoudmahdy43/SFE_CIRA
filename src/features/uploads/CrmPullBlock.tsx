import { useRef, useState, type ReactNode } from 'react'
import { CloudDownload, Loader2 } from 'lucide-react'
import { Button } from '../../components/ui/button'
import { Input, Progress } from '../../components/ui/misc'
import { CRM_LINES } from './visits/crmPlan'

export interface PullState { done: number; total: number; label: string }

/** Shared "Pull from CRM" box: line checkboxes + the type's own date control + Pull. `run` returns files for the wizard (or a message when nothing came). */
export default function CrmPullBlock({ title, note, controls, problem, run, onFiles }: {
  title: string; note: string; controls: ReactNode; problem: string | null
  run: (lines: number[], onProgress: (p: PullState) => void, signal: AbortSignal) => Promise<{ files: File[]; notes: string[]; failed: { label: string; error: string }[] }>
  onFiles: (files: File[]) => void
}) {
  const [lines, setLines] = useState<number[]>([1, 2, 3])
  const [busy, setBusy] = useState(false)
  const [prog, setProg] = useState<PullState | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string[]>([])
  const [failed, setFailed] = useState<{ label: string; error: string }[]>([])
  const abort = useRef<AbortController | null>(null)
  const bad = lines.length === 0 ? 'Pick at least one line.' : problem

  const go = async () => {
    setError(null); setInfo([]); setFailed([]); setBusy(true)
    abort.current = new AbortController()
    try {
      const out = await run(lines, setProg, abort.current.signal)
      setInfo(out.notes); setFailed(out.failed)
      if (out.files.length === 0) setError('The CRM returned nothing for these choices.')
      else onFiles(out.files)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Pull failed')
    } finally { setBusy(false); setProg(null) }
  }

  return (
    <div className="mt-5 rounded-card border p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold"><CloudDownload className="h-4 w-4" aria-hidden /> {title}</h3>
      <p className="mt-1 text-xs text-muted-foreground">{note}</p>
      <div className="mt-3 flex flex-wrap items-end gap-4">
        <fieldset className="flex gap-3 text-sm">
          <legend className="sr-only">Lines</legend>
          {CRM_LINES.map((l) => (
            <label key={l.line} className="flex items-center gap-1.5">
              <input type="checkbox" checked={lines.includes(l.line)} disabled={busy} onChange={(e) => setLines(e.target.checked ? [...lines, l.line] : lines.filter((x) => x !== l.line))} /> {l.label}
            </label>
          ))}
        </fieldset>
        {controls}
        <Button onClick={() => void go()} disabled={busy || bad !== null}>{busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <CloudDownload className="h-4 w-4" aria-hidden />} Pull</Button>
        {busy && <Button variant="outline" onClick={() => abort.current?.abort()}>Cancel</Button>}
      </div>
      {bad && !busy && <p className="mt-2 text-xs text-muted-foreground">{bad}</p>}
      {busy && prog && (
        <div className="mt-3" aria-busy="true">
          <Progress label="CRM pull progress" value={prog.total > 0 ? prog.done / prog.total : 0.05} />
          <p className="mt-1 text-xs text-muted-foreground">{prog.label}</p>
        </div>
      )}
      {error && <div role="alert" className="mt-3 rounded-control bg-danger-soft px-3 py-2 text-sm text-danger">{error}</div>}
      {info.map((t) => <p key={t} className="tnum mt-2 text-sm" role="status">{t}</p>)}
      {failed.length > 0 && <ul className="mt-3 list-disc pl-5 text-xs text-warning">{failed.map((f) => <li key={f.label}>{f.label}: {f.error}</li>)}</ul>}
    </div>
  )
}

export { Input }
