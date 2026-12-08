// Edge Function `crm-pull`: a READ-ONLY, admin-only proxy that fetches CRM report HTML for the Hub.
// It logs in to PulpoPharma with the secrets CRM_USER / CRM_PASS (CRM_ATYPE, CRM_BASE_URL optional), reads the requested
// reports one at a time (PHP locks the session), logs out, and returns the HTML. The browser parses it with the same code
// as a manual upload. Nothing is written to the CRM; nothing is stored here; credentials never leave this function.
//
// Request  (POST, JSON): { jobs: [{ kind: 'visits' | 'gps' | 'leaves' | 'sales' | 'sop', team: 1 | 3 | 4 (9 for sop), sop?: 1 | 2 | 3, from: 'YYYY-MM-DD', to: 'YYYY-MM-DD' }], start?: 0 }
//   ('sales' = the Sales Analysis report of the month of `from`: every product, Units + Values, by Territory)
//   or { coaching: { team, month: 'YYYY-MM', emps?: number[] }, start?: 0 }: without `emps` it answers { emps: [{id,name}] } (the team's
//   employee list); with `emps` it answers { coaching: [{ emp, ok, html?, error? }], next } (Performance Summary report, one per employee).
// Response (JSON): { results: [{ i, ok, html?, bytes?, seconds?, error? }], next: number | null }  (next = index to resume at)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } })

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
const PAUSE_MS = 1500
const REQUEST_TIMEOUT_MS = 100_000
const BUDGET_MS = 110_000 // stop starting new jobs after this; the caller resumes at `next`
const MAX_JOBS = 40
const MAX_IDS = 400
const MAX_EMPS = 80
const MONTH = /^\d{4}-\d{2}$/
const DETAIL_PAUSE_MS = 300
const TEAMS = new Set([1, 3, 4])
const SOP_TEAMS = new Set([1, 3, 4, 9]) // 9 = Pharmacy Line (only the Period Call Rate / SOP report knows it)
const DATE = /^\d{4}-\d{2}-\d{2}$/
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

interface Job { kind: 'visits' | 'gps' | 'leaves' | 'sales' | 'sop'; team: number; from: string; to: string; /** 'sop' only: 1 = PM, 2 = AM, 3 = Pharmacy */ sop?: number; /** one employee (CRM id) instead of the whole team: reaches resigned / inactive employees, whom the team report leaves out */ emp?: number }
interface CoachingReq { team: number; month: string; emps?: number[] }

/** Only these report pages can be read; anything else is refused before a request is made. */
const PATH: Record<Job['kind'], string> = { visits: 'report_ter_visits.php', gps: 'report_ter_visits_gps.php', leaves: 'report_vacations.php', sales: 'report_sales_analysis.php', sop: 'report_visits_sop_period1.php' }
const SEARCH: Record<Job['kind'], string> = { visits: 'report_ter_visits_search.php', gps: 'report_ter_visits_gps_search.php', leaves: 'report_vacations_search.php', sales: 'report_sales_analysis_search.php', sop: 'report_visits_sop_period_search.php' }

function reportParams(j: Job, emp: string): URLSearchParams {
  const p = new URLSearchParams()
  const add = (k: string, v: string) => p.set(k, v)
  if (j.kind === 'leaves') { add('team', String(j.team)); add('emp', emp); add('vtype', ''); add('dfrom', j.from); add('dto', j.to); return p }
  add('team', String(j.team)); add('emp', emp)
  if (j.kind === 'visits') add('wteam', '')
  add('dfrom', j.from); add('dto', j.to); add('vtype', '1'); add('vmembers', '')
  if (j.kind === 'visits') add('spoint', '')
  add('specialty', ''); add('shift', '')
  if (j.kind === 'visits') add('clarification', '')
  else { add('gps', ''); add('deviation', ''); add('ids', '') }
  for (let k = 1; k <= 6; k++) add(`acctype_${k}`, String(k)) // the value of each box is its own number
  if (j.kind === 'visits') for (const k of [-1, -2, -3]) add(`acctype_${k}`, String(k))
  return p
}

class Crm {
  private sid: string | null = null
  private last = 0
  constructor(private base: URL, private user: string, private pass: string, private atype: string) {}

  private async paced<T>(fn: () => Promise<T>): Promise<T> {
    const wait = this.last + PAUSE_MS - Date.now()
    if (wait > 0) await sleep(wait)
    try { return await fn() } finally { this.last = Date.now() }
  }
  private takeCookie(res: Response) {
    for (const c of res.headers.getSetCookie?.() ?? []) {
      const m = /^PHPSESSID=([^;]*)/.exec(c)
      if (m) this.sid = m[1]
    }
  }
  private headers(referer?: string): HeadersInit {
    return { 'user-agent': UA, accept: 'text/html,application/xhtml+xml,*/*;q=0.8', cookie: `PHPSESSID=${this.sid}`, ...(referer ? { referer } : {}) }
  }
  private static isLogin = (html: string) => /name=["']uname["']/i.test(html)

  async login() {
    const first = await this.paced(() => fetch(this.base, { redirect: 'manual', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60_000) }))
    if (first.status >= 400) throw new Error(`CRM login page returned HTTP ${first.status} (blocked or down?)`)
    this.takeCookie(first)
    await first.arrayBuffer()
    if (!this.sid) throw new Error('CRM did not hand out a session cookie')
    const body = new URLSearchParams({ uname: this.user, upass: this.pass, atype: this.atype, page: '0', button: 'Login' })
    const post = await this.paced(() => fetch(new URL('index.php', this.base), {
      method: 'POST', redirect: 'manual', body, signal: AbortSignal.timeout(60_000),
      headers: { ...this.headers(this.base.href), 'content-type': 'application/x-www-form-urlencoded' },
    }))
    this.takeCookie(post)
    if (post.status === 403 || post.status === 429) throw new Error(`CRM login refused (HTTP ${post.status}): IP block or rate limit`)
    await post.arrayBuffer()
    const check = await this.paced(() => fetch(new URL('reports.php', this.base), { redirect: 'manual', headers: this.headers(), signal: AbortSignal.timeout(60_000) }))
    this.takeCookie(check)
    const html = await check.text()
    if (check.status >= 400 || Crm.isLogin(html)) throw new Error('CRM login was not accepted (wrong credentials/account type, or this server is blocked)')
  }

  /** The Sales Analysis form's own drop-down for a team and year: the Country division and every product box (the CRM fills them in with the same call). */
  async salesFilters(team: number, year: string): Promise<{ div: string; products: string[] }> {
    const url = new URL('show_data.php', this.base)
    url.search = new URLSearchParams({ page: 'salesanfilters', p1: '', p2: 'salesanfilters', p3: String(team), p4: '', p5: '', p6: year }).toString()
    const res = await this.paced(() => fetch(url, { redirect: 'manual', headers: this.headers(new URL('report_sales_analysis_search.php', this.base).href), signal: AbortSignal.timeout(60_000) }))
    this.takeCookie(res)
    const text = await res.text()
    if (res.status >= 400) throw new Error(`CRM sales filters returned HTTP ${res.status}`)
    if (Crm.isLogin(text)) throw new Error('CRM session was lost (login form returned)')
    const div = /<option\s+value\s*=\s*['"]?(\d+)['"]?[^>]*>\s*Country\s*-&gt;|<option\s+value\s*=\s*['"]?(\d+)['"]?[^>]*>\s*Country\s*->/i.exec(text)
    const divId = div ? (div[1] ?? div[2]) : null
    const products = [...text.matchAll(/name\s*=\s*['"]?product_(\d+)['"]?/gi)].map((m) => m[1])
    if (!divId || products.length === 0) throw new Error('CRM sales filters did not list the division / products')
    return { div: divId, products }
  }

  /** GET one allow-listed report. The search page is opened first so the Referer is what a real form submit sends. */
  async report(j: Job, emp: string): Promise<string> {
    const search = new URL(SEARCH[j.kind], this.base)
    const url = new URL(PATH[j.kind], this.base)
    if (j.kind === 'sales') {
      // one month, Units + Values, every product, by Territory: what the form sends when all boxes are ticked and one month is picked
      const year = j.from.slice(0, 4); const m = Number(j.from.slice(5, 7)) - 1
      const f = await this.salesFilters(j.team, year)
      const p = new URLSearchParams({ team: String(j.team), qyear: year, div: f.div })
      for (const id of f.products) p.set(`product_${id}`, id)
      p.set(`month_${m}`, String(m)); p.set('factor_u', '1'); p.set('factor_v', '1'); p.set('grouplevel', '4')
      url.search = p.toString()
    } else if (j.kind === 'sop') {
      // Period Call Rate (SOP) report of the Daily Reporting page: one day, by Territory; type 1 = PM, 2 = AM, 3 = Pharmacy
      url.search = new URLSearchParams({ team: String(j.team), div: '', type: String(j.sop), groupby: '4', sdate: j.from, edate: j.to }).toString()
    } else url.search = reportParams(j, emp).toString()
    const res = await this.paced(() => fetch(url, { redirect: 'manual', headers: this.headers(search.href), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }))
    this.takeCookie(res)
    const text = await res.text()
    if (res.status >= 400) throw new Error(`CRM report returned HTTP ${res.status}`)
    if (Crm.isLogin(text)) throw new Error('CRM session was lost (login form returned)')
    return text
  }

  /** One visit detail fragment (read only). Short pause: the fragment is ~10 KB. */
  async detail(id: number): Promise<{ id: number; account_id: string | null; doctor_id: string | null; visit_time: string | null }> {
    const url = new URL('user.visit_view.php', this.base)
    url.searchParams.set('id', String(id))
    const wait = this.last + DETAIL_PAUSE_MS - Date.now()
    if (wait > 0) await sleep(wait)
    let text: string
    try {
      const res = await fetch(url, { redirect: 'manual', headers: this.headers(new URL('home.php', this.base).href), signal: AbortSignal.timeout(30_000) })
      this.takeCookie(res)
      text = await res.text()
      if (res.status >= 400) throw new Error(`HTTP ${res.status}`)
    } finally { this.last = Date.now() }
    if (Crm.isLogin(text)) throw new Error('CRM session was lost (login form returned)')
    return { id, ...parseDetail(text) }
  }

  /** The team's employee list (the options the CRM fills into its Employee drop-down). */
  async teamEmployees(team: number, status = '1'): Promise<{ id: number; name: string }[]> {
    const url = new URL('show_data.php', this.base)
    url.search = new URLSearchParams({ page: 'teamemplist', p1: '', p2: 'teamemplist', p3: String(team), p4: '', p5: '', p6: status }).toString()
    const res = await this.paced(() => fetch(url, { redirect: 'manual', headers: this.headers(new URL('report_coaching_summary_search.php', this.base).href), signal: AbortSignal.timeout(60_000) }))
    this.takeCookie(res)
    const text = await res.text()
    if (res.status >= 400) throw new Error(`CRM employee list returned HTTP ${res.status}`)
    if (Crm.isLogin(text)) throw new Error('CRM session was lost (login form returned)')
    const out: { id: number; name: string }[] = []
    for (const m of text.matchAll(/<option\s+value\s*=\s*['"]?(\d+)['"]?[^>]*>([^<]*)/gi)) out.push({ id: Number(m[1]), name: m[2].replace(/&nbsp;/g, ' ').trim() })
    return out
  }

  /** Performance Summary (one employee, one month): every skill with each evaluation's visit id, date, evaluator and score. */
  async coachingSummary(team: number, emp: number, month: string): Promise<string> {
    const url = new URL('report_coaching_summary.php', this.base)
    url.search = new URLSearchParams({ team: String(team), emp: String(emp), sdate: month }).toString()
    const res = await this.paced(() => fetch(url, { redirect: 'manual', headers: this.headers(new URL('report_coaching_summary_search.php', this.base).href), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) }))
    this.takeCookie(res)
    const text = await res.text()
    if (res.status >= 400) throw new Error(`CRM report returned HTTP ${res.status}`)
    if (Crm.isLogin(text)) throw new Error('CRM session was lost (login form returned)')
    return text
  }

  async logout() {
    if (!this.sid) return
    try { await this.paced(async () => { const r = await fetch(new URL('logout.php', this.base), { redirect: 'manual', headers: this.headers(), signal: AbortSignal.timeout(30_000) }); await r.arrayBuffer() }) } catch { /* ignore */ }
    this.sid = null
  }
}

/** Account ID / Doctor ID / AM-PM of a visit detail fragment: "<td>Account <td class=vdata> 889 <span>name</span>", "<td>Doctor <td class=vdata>18028 name". */
export function parseDetail(html: string): { account_id: string | null; doctor_id: string | null; visit_time: string | null } {
  const num = (label: string) => new RegExp(`<td[^>]*>\\s*${label}\\s*<td[^>]*>\\s*(\\d+)\\b`, 'i').exec(html)?.[1] ?? null
  const vt = /<td[^>]*>\s*Visit Time\s*<td[^>]*>\s*(AM|PM)\b/i.exec(html)?.[1] ?? null
  return { account_id: num('Account'), doctor_id: num('Doctor'), visit_time: vt }
}

/** True when the report has at least one data row. */
const hasRows = (html: string) => /<tr\s+align=['"]center['"]\s+valign=['"]top['"]/i.test(html)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405)

  // 1. caller must be a signed-in Hub administrator (assert_admin raises otherwise)
  const auth = req.headers.get('Authorization') ?? ''
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } })
  const { error: adminErr } = await sb.rpc('assert_admin')
  if (adminErr) return json({ error: 'Administrators only.' }, 403)

  // 2. validate the request
  let body: { jobs?: Job[]; ids?: number[]; coaching?: CoachingReq; employees?: { team: number }; start?: number }
  try { body = await req.json() } catch { return json({ error: 'Invalid JSON' }, 400) }
  const jobs = body.jobs ?? []
  const ids = body.ids ?? []
  const start = Math.max(0, Number(body.start ?? 0) | 0)
  const detailMode = ids.length > 0
  const co = body.coaching
  const lister = body.employees
  if (lister) {
    if (!TEAMS.has(lister.team)) return json({ error: 'Bad employees request' }, 400)
  } else if (co) {
    const emps = co.emps ?? []
    if (!TEAMS.has(co.team) || !MONTH.test(co.month) || emps.length > MAX_EMPS || emps.some((x) => !Number.isSafeInteger(x) || x <= 0)) return json({ error: 'Bad coaching request' }, 400)
  } else if (detailMode) {
    if (ids.length > MAX_IDS || ids.some((x) => !Number.isSafeInteger(x) || x <= 0)) return json({ error: `Send 1 to ${MAX_IDS} numeric visit ids` }, 400)
  } else {
    if (jobs.length === 0 || jobs.length > MAX_JOBS) return json({ error: `Send 1 to ${MAX_JOBS} jobs` }, 400)
    for (const j of jobs) {
      if (!(j.kind in PATH) || !(j.kind === 'sop' ? SOP_TEAMS : TEAMS).has(j.team) || (j.kind === 'sop' && ![1, 2, 3].includes(Number(j.sop))) || !DATE.test(j.from) || !DATE.test(j.to) || j.from > j.to || (j.emp !== undefined && (!Number.isSafeInteger(j.emp) || j.emp <= 0))) return json({ error: `Bad job: ${JSON.stringify(j)}` }, 400)
    }
  }

  const user = Deno.env.get('CRM_USER'); const pass = Deno.env.get('CRM_PASS')
  if (!user || !pass) return json({ error: 'CRM_USER / CRM_PASS secrets are not set on the Edge Function.' }, 500)
  const base = (Deno.env.get('CRM_BASE_URL') ?? 'https://pulpo-cira.cloud/2026/crm/').trim()
  const crm = new Crm(new URL(base.endsWith('/') ? base : `${base}/`), user, pass, Deno.env.get('CRM_ATYPE') ?? 'admin')

  const t0 = Date.now()
  const results: { i: number; ok: boolean; html?: string; bytes?: number; seconds?: number; error?: string }[] = []
  let next: number | null = null
  try {
    await crm.login()
    if (lister) {
      // the Employee drop-down under every status value the CRM form may send: the Hub keeps the people who are not in the default list
      const lists: Record<string, { id: number; name: string }[]> = {}
      for (const v of ['1', '0', '2', '3', '']) lists[v === '' ? 'blank' : v] = await crm.teamEmployees(lister.team, v)
      return json({ lists })
    }
    if (co) {
      if (!co.emps || co.emps.length === 0) return json({ emps: await crm.teamEmployees(co.team) })
      const out: { emp: number; ok: boolean; html?: string; error?: string }[] = []
      for (let i = start; i < co.emps.length; i++) {
        if (Date.now() - t0 > BUDGET_MS) { next = i; break }
        try { out.push({ emp: co.emps[i], ok: true, html: await crm.coachingSummary(co.team, co.emps[i], co.month) }) } catch (e) { out.push({ emp: co.emps[i], ok: false, error: e instanceof Error ? e.message : 'failed' }) }
      }
      return json({ coaching: out, next })
    }
    if (detailMode) {
      const rows: { id: number; account_id: string | null; doctor_id: string | null; visit_time: string | null; error?: string }[] = []
      for (let i = start; i < ids.length; i++) {
        if (Date.now() - t0 > BUDGET_MS) { next = i; break }
        try { rows.push(await crm.detail(ids[i])) } catch (e) { rows.push({ id: ids[i], account_id: null, doctor_id: null, visit_time: null, error: e instanceof Error ? e.message : 'failed' }) }
      }
      return json({ details: rows, next })
    }
    for (let i = start; i < jobs.length; i++) {
      if (Date.now() - t0 > BUDGET_MS) { next = i; break }
      const t1 = Date.now()
      try {
        let html = await crm.report(jobs[i], jobs[i].emp ? String(jobs[i].emp) : '0')
        // the GPS form may want a blank employee instead of 0: retry once when nothing came back
        if (jobs[i].kind === 'gps' && !hasRows(html)) { const alt = await crm.report(jobs[i], jobs[i].emp ? String(jobs[i].emp) : ''); if (hasRows(alt)) html = alt }
        results.push({ i, ok: true, html, bytes: html.length, seconds: Math.round((Date.now() - t1) / 100) / 10 })
      } catch (e) {
        results.push({ i, ok: false, error: e instanceof Error ? e.message : 'failed' })
      }
    }
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'CRM login failed' }, 502)
  } finally {
    await crm.logout()
  }
  return json({ results, next })
})
