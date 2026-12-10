import { supabase } from '../../lib/supabase'
import { loginEmail, pinToPassword, type FieldCfg, type PortalKind, type PortalStatus } from './portalLogic'

export interface PortalMe {
  role: 'admin' | 'dm' | 'rep'
  name: string
  code?: string
  rep_id?: number
  manager_id?: number
  box?: string
  line?: string
  manager?: string | null
  territories?: { name: string; bricks: string[] }[]
}
export interface Lookups { specialities: string[]; clinic_specialities: { name: string; ar: string }[]; account_types: string[]; classes: string[]; deact_reasons: string[]; fields: FieldCfg[] }
export interface MyDoctor { doctor_id: number; doctor_name: string; account_name: string | null; account_type: string | null; speciality: string | null; class: string | null; brick: string | null; territory: string | null }
export interface PortalRequest {
  id: number; batch_id: number | null; kind: PortalKind; status: PortalStatus
  rep_id: number; rep_name: string; rep_code: string; line: string | null; box: string | null
  account_type: string | null; doctor_name: string | null; account_name: string | null; department: string | null
  address: string | null; phone: string | null; territory: string | null; brick: string | null
  speciality: string | null; class: string | null; notes: string | null
  doctor_id: number | null; current_doctor: string | null
  changes: Record<string, { old: string | null; new: string }> | null; reason: string | null
  created_at: string; updated_at: string; decided_at: string | null; decision_note: string | null; sfe_note: string | null; done_at: string | null; month: string | null
  acct_prefix: string | null; acct_base: string | null; entry_mode: 'name' | 'clinic' | null
  manager_name: string | null; cur_account: string | null; cur_account_type: string | null; cur_speciality: string | null; cur_territory: string | null; cur_brick: string | null
}
export interface Notification { id: number; request_id: number | null; message: string; is_read: boolean; created_at: string }
export interface HistoryRow { created_at: string; from_status: string | null; to_status: string; by_name: string | null; reason: string | null }
export type ExportRow = Record<string, string | number | null | Record<string, { old: string | null; new: string }>>

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const portalMe = () => rpc<PortalMe | null>('portal_me')
export const portalLookups = () => rpc<Lookups>('portal_lookups')
export const myDoctors = (q: string, f: { type?: string; territory?: string; brick?: string } = {}) =>
  rpc<MyDoctor[]>('portal_my_doctors', { p_q: q, p_type: f.type ?? '', p_territory: f.territory ?? '', p_brick: f.brick ?? '' })
export const saveItem = (p: Record<string, unknown>) => rpc<number>('portal_save_item', { p })
export const deleteItem = (id: number) => rpc<void>('portal_delete_item', { p_id: id })
export const submitBatch = () => rpc<number>('portal_submit_batch')
export const listRequests = (status: string | null = null) => rpc<PortalRequest[]>('portal_requests_list', { p_status: status })
export const statusHistory = (id: number) => rpc<HistoryRow[]>('portal_status_history', { p_id: id })
export const managerDecide = (id: number, action: 'approve' | 'reject' | 'edit', reason: string) => rpc<void>('portal_manager_decide', { p_id: id, p_action: action, p_reason: reason })
export const managerApproveRep = (repId: number) => rpc<number>('portal_manager_approve_rep', { p_rep: repId })
export const sfeDecide = (ids: number[], action: 'progress' | 'complete' | 'reject', reason: string) => rpc<number>('portal_sfe_decide', { p_ids: ids, p_action: action, p_reason: reason })
export const exportRows = (ids: number[]) => rpc<ExportRow[]>('portal_export_rows', { p_ids: ids })
export const notificationsList = () => rpc<Notification[]>('portal_notifications_list')
export const notificationsRead = () => rpc<void>('portal_notifications_read')

/** Sign in with employee code + PIN (tries rep, then manager). */
export async function codeSignIn(code: string, pin: string): Promise<string | null> {
  for (const role of ['rep', 'dm'] as const) {
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(role, code), password: pinToPassword(pin) })
    if (!error) return null
  }
  return 'Wrong code or PIN'
}

/** Change PIN: the current PIN is re-checked first. */
export async function changePin(current: string, next: string): Promise<string | null> {
  const { data } = await supabase.auth.getUser()
  const email = data.user?.email
  if (!email) return 'Not signed in'
  const { error: bad } = await supabase.auth.signInWithPassword({ email, password: pinToPassword(current) })
  if (bad) return 'Current PIN is wrong'
  const { error } = await supabase.auth.updateUser({ password: pinToPassword(next) })
  return error ? error.message : null
}
