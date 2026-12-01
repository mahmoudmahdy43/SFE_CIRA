/** Parsing of the CRM "Performance Summary" (report_coaching_summary.php): per skill, one line per evaluation. Pure string code (no DOM) so it runs in Node tests. */

export interface CrmCoachingRow {
  team_name: string; emp_id: string; emp_name: string; month: string
  skill_code: string; skill_name: string; visit_id: string; visit_date: string; evaluator: string; score: string
}

const clean = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&').replace(/\s+/g, ' ').trim()

/**
 * The CRM page leaves its <td>/<tr> tags unclosed, so this reads it in document order with one regex:
 *   skill header   <td style=..>Q7 Deliver and handling objection
 *   evaluation     <td>(1081) 2026-11-07<td>Evaluator<td><td width='100'>3<td ...>&nbsp;...
 * Each evaluation belongs to the last skill header above it. Evaluations without a numeric score are skipped.
 */
const TOKEN = /<td[^>]*>\s*(Q\d{1,2})\s+([^<]{2,120})|<td[^>]*>\s*\((\d+)\)\s*(\d{4}-\d\d-\d\d)\s*(?:<\/td>)?\s*<td[^>]*>([^<]*)(?:<\/td>)?\s*<td[^>]*>[^<]*(?:<\/td>)?\s*<td[^>]*>\s*(\d+(?:\.\d+)?)\s*(?:<|$)/gi

export function parseCoachingSummary(html: string, ctx: { team_name: string; emp_id: string; emp_name: string; month: string }): CrmCoachingRow[] {
  const out: CrmCoachingRow[] = []
  let skill: { code: string; name: string } | null = null
  for (const m of html.matchAll(TOKEN)) {
    if (m[1]) { skill = { code: m[1].toUpperCase(), name: clean(m[2]) }; continue }
    if (!skill) continue
    out.push({ ...ctx, skill_code: skill.code, skill_name: skill.name, visit_id: m[3], visit_date: m[4], evaluator: clean(m[5]), score: m[6] })
  }
  return out
}

export const COACHING_FILE_HEADERS = ['team_name', 'emp_id', 'emp_name', 'month', 'skill_code', 'skill_name', 'visit_id', 'visit_date', 'evaluator', 'score']
export const toCoachingAoa = (rows: CrmCoachingRow[]): string[][] => [COACHING_FILE_HEADERS, ...rows.map((r) => COACHING_FILE_HEADERS.map((h) => r[h as keyof CrmCoachingRow]))]
