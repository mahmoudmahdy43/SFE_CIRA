import { supabase } from '../../lib/supabase'
import { loginEmail, pinToPassword } from './portalLogic'

export interface PortalMe {
  role: 'admin' | 'dm' | 'rep'
  name: string
  code?: string
  rep_id?: number
  manager_id?: number
  box?: string
  line?: string
  territories?: { name: string; bricks: string[] }[]
}
export interface Lookups { specialities: string[]; account_types: string[]; classes: string[] }
export interface MyDoctor { doctor_id: number; doctor_name: string; account_name: string | null; account_type: string | null; speciality: string | null; class: string | null; brick: string | null }
export interface PortalRequest {
  id: number; kind: 'add' | 'deactivate' | 'edit'; status: 'pending' | 'approved' | 'rejected' | 'done'
  rep_id: number; rep_name: string; rep_code: string; line: string | null; box: string | null
  account_type: string | null; doctor_name: string | null; account_name: string | null; address: string | null; phone: string | null
  territory: string | null; brick: string | null; speciality: string | null; class: string | null; notes: string | null
  doctor_id: number | null; current_doctor: string | null; changes: Record<string, string> | null; reason: string | null
  created_at: string; decided_at: string | null; decision_note: string | null; done_at: string | null
}

async function rpc<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw new Error(error.message)
  return data as T
}

export const portalMe = () => rpc<PortalMe | null>('portal_me')
export const portalLookups = () => rpc<Lookups>('portal_lookups')
export const myDoctors = (q: string) => rpc<MyDoctor[]>('portal_my_doctors', { p_q: q })
export const submitRequest = (p: Record<string, unknown>) => rpc<number>('portal_submit', { p })
export const listRequests = (status: string | null) => rpc<PortalRequest[]>('portal_requests_list', { p_status: status })
export const decide = (id: number, approve: boolean, note: string) => rpc<void>('portal_decide', { p_id: id, p_approve: approve, p_note: note })
export const markDone = (ids: number[]) => rpc<number>('portal_mark_done', { p_ids: ids })
export const exportRows = (ids: number[]) => rpc<Record<string, string | number | null>[]>('portal_export_rows', { p_ids: ids })

/** Sign in with employee code + PIN (tries rep, then manager). */
export async function codeSignIn(code: string, pin: string): Promise<string | null> {
  for (const role of ['rep', 'dm'] as const) {
    const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(role, code), password: pinToPassword(pin) })
    if (!error) return null
  }
  return 'Wrong code or PIN'
}

export async function changePin(pin: string): Promise<string | null> {
  const { error } = await supabase.auth.updateUser({ password: pinToPassword(pin) })
  return error ? error.message : null
}
