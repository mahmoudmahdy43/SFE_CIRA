import { rpcAll, type Raw } from './reports'
import { fetchAll } from './core'
import { skillCatalog } from '../../features/reports/coachingMath'
import type { Pack, PackRep } from '../../features/reports/ftCoachingMath'
import {
  monthsWithData, normalizeEffect, toEffectRow, toRepMonth, toRepSummary, toRepVisit, toSkillRow, toTrendRow,
  type EffectRow, type EvalGroup, type RepMonth, type RepSummary, type RepVisit, type SkillRow, type TrendRow,
} from '../../features/reports/coachingMath'

/** Month-start dates in, one row per month with coaching out (coaching_company_trend). */
export async function fetchCoachingTrend(from: string, to: string): Promise<TrendRow[]> {
  return monthsWithData((await rpcAll('coaching_company_trend', { p_from: from, p_to: to }, ['month'])).map(toTrendRow))
}

export async function fetchCoachingSkills(from: string, to: string, group: EvalGroup): Promise<SkillRow[]> {
  return (await rpcAll('coaching_skill_matrix', { p_from: from, p_to: to, p_group: group }, ['scope_type', 'scope_key', 'sort'])).map(toSkillRow)
}

export async function fetchCoachingReps(from: string, to: string, group: EvalGroup, gap: number): Promise<RepSummary[]> {
  return (await rpcAll('coaching_rep_summary', { p_from: from, p_to: to, p_group: group, p_gap: gap }, ['rep_key'])).map(toRepSummary)
}

export async function fetchCoachingRepMonths(from: string, to: string, group: EvalGroup): Promise<RepMonth[]> {
  return (await rpcAll('coaching_rep_months', { p_from: from, p_to: to, p_group: group }, ['rep_key', 'month'])).map(toRepMonth)
}

export async function fetchCoachingRepVisits(repKey: string, from: string, to: string, group: EvalGroup): Promise<RepVisit[]> {
  return (await rpcAll('coaching_rep_visits', { p_rep_key: repKey, p_from: from, p_to: to, p_group: group }, ['seq'])).map(toRepVisit)
}

export async function fetchCoachingEffect(from: string, to: string, group: EvalGroup): Promise<EffectRow[]> {
  return normalizeEffect((await rpcAll('coaching_effect', { p_from: from, p_to: to, p_group: group }, ['band'])).map(toEffectRow))
}

/**
 * Everything the "Field Trainer vs Manager" report needs: reps with coaching in the period, their visits (every evaluator),
 * the skill list and each rep's box. Visits are read per rep (coaching_rep_visits), a few at a time.
 */
export async function fetchFtPack(from: string, to: string): Promise<Pack> {
  const [reps, skillRows, orgRows] = await Promise.all([
    fetchCoachingReps(from, to, 'ALL', 0),
    fetchCoachingSkills(from, to, 'ALL'),
    fetchAll<Raw>('v_rep_org_month', 'month,rep_id,box', ['month', 'rep_id'], (q) => q.gte('month', from.slice(0, 7) + '-01').lte('month', to.slice(0, 7) + '-01')),
  ])
  const box = new Map<number, string>()
  for (const r of orgRows) { const id = Number(r.rep_id); const b = r.box === null || r.box === undefined ? '' : String(r.box); if (Number.isFinite(id) && b) box.set(id, b) } // rows are ordered by month: the latest box wins
  const withVisits = reps.filter((r) => r.visits > 0)
  const out: PackRep[] = []
  let next = 0
  const worker = async () => {
    for (let i = next++; i < withVisits.length; i = next++) {
      const r = withVisits[i]
      const visits = await fetchCoachingRepVisits(r.rep_key, from, to, 'ALL')
      out[i] = {
        rep_key: r.rep_key, rep_id: r.rep_id, rep_name: r.rep_name, rep_code: r.rep_code, line: r.line, manager: r.manager, box: r.rep_id === null ? null : box.get(r.rep_id) ?? null,
        visits: visits.map((v) => ({ visit_id: v.visit_id, visit_date: v.visit_date, month: v.month, evaluator: v.evaluator, eval_group: v.eval_group, scores: v.scores })),
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(6, withVisits.length) }, worker))
  return { reps: out.filter(Boolean), skills: skillCatalog(skillRows), from, to }
}
