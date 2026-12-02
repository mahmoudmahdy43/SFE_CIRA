import { useState } from 'react'
import CrmPullBlock, { Input } from '../CrmPullBlock'
import { todayIso } from '../../../lib/norm'
import { pullSalesFromCrm } from './crmSales'
import { monthStart } from './salesPullPlan'

/** Previous month by default: the month that just closed is the one to pull. */
const lastMonth = (): string => {
  const t = todayIso()
  const y = Number(t.slice(0, 4)); const m = Number(t.slice(5, 7))
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}

export default function CrmSalesPanel({ onFiles }: { onFiles: (files: File[]) => void }) {
  const [month, setMonth] = useState(lastMonth())
  return (
    <CrmPullBlock
      title="Pull from CRM"
      note="Reads the Sales Analysis report of the month for each line from the CRM (read only: every product, Units and Values, by Territory) and opens it in the preview below, exactly like dropped files. Nothing is loaded until you confirm there."
      problem={monthStart(month) ? null : 'Pick a month.'}
      controls={<label className="text-xs">Month <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="mt-1 w-40" /></label>}
      run={async (lines, onProgress, signal) => {
        const o = await pullSalesFromCrm(lines, month, onProgress, signal)
        return { files: o.files, failed: o.failed, notes: [] }
      }}
      onFiles={onFiles}
    />
  )
}
