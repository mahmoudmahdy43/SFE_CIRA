/** Pure helpers of "Pull Sales from CRM" (no imports: unit-tested in Node). */

/** "2026-10" -> the first day of that month, or null when it is not a month. */
export const monthStart = (month: string): string | null => (/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? `${month}-01` : null)

/** The name the sales wizard reads month and line from ("10_1.xls" = month 10, CIRA 1). The report's own content decides in the end. */
export const salesFileName = (month: string, line: number): string => `${Number(month.slice(5, 7))}_${line}.xls`

/** The report has data rows (a territory line); an empty answer carries the headings only. */
export const salesHasRows = (html: string): boolean => /<tr\s+align=['"]center['"][^>]*>\s*<td>T</i.test(html) || /<nobr>[^<]+<\/nobr><th[^>]*>\|/i.test(html)
