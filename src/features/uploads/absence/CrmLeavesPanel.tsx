import { useState } from 'react'
import CrmPullBlock, { Input } from '../CrmPullBlock'
import { addDaysIso, todayIso } from '../../../lib/norm'
import { validRange } from '../visits/crmPlan'
import { pullLeavesFromCrm } from './crmLeaves'

export default function CrmLeavesPanel({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [from, setFrom] = useState(`${todayIso().slice(0, 7)}-01`)
  const [to, setTo] = useState(addDaysIso(todayIso(), 30))
  return (
    <CrmPullBlock
      title="Pull from CRM"
      note="Reads the Vacations Report of each line straight from the CRM (read only) and opens it in the preview below, exactly like dropped files. Nothing is loaded until you confirm there."
      problem={validRange(from, to)}
      controls={<>
        <label className="text-xs">From <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-40" /></label>
        <label className="text-xs">To <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1 w-40" /></label>
      </>}
      run={async (lines, onProgress, signal) => {
        const o = await pullLeavesFromCrm(lines, from, to, onProgress, signal)
        return { files: o.files, failed: o.failed, notes: [] }
      }}
      onFiles={onFiles}
    />
  )
}
