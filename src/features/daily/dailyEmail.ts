/** The daily e-mail body, built from the CIRA lines' rows. Pure (type imports only). */
import type { DailyRow } from './dailyMath'

export interface EmailLine { line: number; /** null = no files loaded for this line */ rows: DailyRow[] | null }

const UNREPORTED = 'Unreported Day'
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const FONT = 'font-family:Aptos,Calibri,Arial,sans-serif;font-size:11pt;color:#000000'
const CELL = 'border:1px solid #000000;padding:3px 14px;text-align:center'

const table = (head: string[], body: string[][]): string => {
  const tr = (cells: string[], bg: string, bold: boolean) =>
    `<tr>${cells.map((c) => `<td bgcolor="${bg}" style="${CELL};background:${bg};${bold ? 'font-weight:bold;' : ''}${FONT}">${esc(c)}</td>`).join('')}</tr>`
  return `<table cellspacing="0" cellpadding="0" style="border-collapse:collapse">${tr(head, '#CFE2F3', true)}${body.map((r) => tr(r, '#FCDDE0', false)).join('')}</table>`
}

/** Both forms of the body: HTML for pasting into the mail client, plain text as the fallback. `date` = YYYY-MM-DD. */
export function buildDailyEmail(date: string, lines: EmailLine[]): { html: string; text: string } {
  const [y, m, d] = date.split('-').map(Number)
  const day = `${d}-${m}-${y}`
  const summary = lines.map((l) => [`CIRA ${l.line}`, l.rows === null ? '-' : String(l.rows.filter((r) => r.reporting === UNREPORTED).length)])
  const reps = lines.flatMap((l) => (l.rows ?? []).filter((r) => r.reporting === UNREPORTED).map((r) => [`CIRA ${l.line}`, r.districtManager, r.rep, r.reporting]))
  const sumHead = ['LINE', 'SUM OF PM MISSING DAY']
  const repHead = ['LINE', 'DM', 'MR', 'REPORTING STATUS']
  const none = 'All Medical Representatives submitted CRM activity.'
  const p = (inner: string) => `<p style="${FONT}">${inner}</p>`
  const title = (t: string) => p(`<b><u>${t}</u></b>`)
  const html = `<div style="${FONT}">` +
    p('<b>Good Afternoon!</b>') +
    p(`Attached is the Daily Medical Representative Reporting Dashboard <b>for the previous day (${day}).</b>`) +
    title('Summary') + table(sumHead, summary) +
    (reps.length > 0 ? title('The following Medical Representatives did not submit any CRM activity :') + table(repHead, reps) : p(none)) +
    p('This report will be generated and shared daily after <b style="color:#C9211E">2:00 PM</b>. <b>Therefore, please ensure that your team\'s previous day\'s visits are fully synchronized with the CRM system before this time.</b>') +
    p('Regards,') + '</div>'
  const rowsText = (head: string[], body: string[][]) => [head, ...body].map((r) => r.join('\t')).join('\n')
  const text = [
    'Good Afternoon!',
    `Attached is the Daily Medical Representative Reporting Dashboard for the previous day (${day}).`,
    `Summary\n${rowsText(sumHead, summary)}`,
    reps.length > 0 ? `The following Medical Representatives did not submit any CRM activity :\n${rowsText(repHead, reps)}` : none,
    "This report will be generated and shared daily after 2:00 PM. Therefore, please ensure that your team's previous day's visits are fully synchronized with the CRM system before this time.",
    'Regards,',
  ].join('\n\n')
  return { html, text }
}
