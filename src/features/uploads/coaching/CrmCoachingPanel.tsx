import { useState } from 'react'
import CrmPullBlock, { Input } from '../CrmPullBlock'
import { todayIso } from '../../../lib/norm'
import { pullCoachingFromCrm } from './crmCoaching'

export default function CrmCoachingPanel({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [month, setMonth] = useState(todayIso().slice(0, 7))
  return (
    <CrmPullBlock
      title="Pull from CRM"
      note="Reads each rep's Performance Summary for the month from the CRM (read only: every evaluation with its 15 skill scores) and opens it in the preview below as a normal coaching file. Takes about a minute per line."
      problem={/^\d{4}-\d{2}$/.test(month) ? null : 'Pick a month.'}
      controls={<label className="text-xs">Month <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="mt-1 w-40" /></label>}
      run={async (lines, onProgress, signal) => {
        const o = await pullCoachingFromCrm(lines, month, onProgress, signal)
        return { files: o.files, failed: o.failed, notes: [`${o.visits.toLocaleString()} evaluations, ${o.rows.toLocaleString()} skill rows read from the CRM.`] }
      }}
      onFiles={onFiles}
    />
  )
}
