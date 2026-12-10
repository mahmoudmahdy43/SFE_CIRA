/** Pure helpers of the Rep Portal (no imports, so native-node tests can load this file). */

export const EMAIL_DOMAIN = 'portal.cira.app'
export const PIN_PREFIX = 'cira-'

/** Username (employee code) -> the e-mail the account was created with. */
export function loginEmail(role: 'rep' | 'dm', code: string): string {
  const clean = code.trim().toLowerCase().replace(/[^a-z0-9]/g, '')
  return `${role === 'rep' ? 'rep-' : 'dm-'}${clean}@${EMAIL_DOMAIN}`
}

/** Supabase needs >= 6 characters; the PIN is padded so a 4-digit PIN works. */
export function pinToPassword(pin: string): string {
  return PIN_PREFIX + pin.trim()
}

export function pinProblem(pin: string): string | null {
  if (!/^\d{4,12}$/.test(pin.trim())) return 'PIN must be 4 to 12 digits'
  return null
}

/** True when the name starts with a title (Dr / د. / دكتور / أ.د). */
export function hasTitlePrefix(name: string): boolean {
  return /^\s*(د\.?|دكتور|دكتورة|دكتوره|أ\.?\s?د\.?|ا\.?\s?د\.?|dr\.?|prof\.?)(\s|$)/i.test(name)
}

const TITLE = 'د\\.|دكتور|دكتورة|دكتوره|أ\\.?\\s?د\\.?|ا\\.?\\s?د\\.?|dr\\.?|prof\\.?|د'

/** Same rules as the database function portal_clean_name: strip titles, keep letters and single spaces. */
export function cleanName(raw: string): string {
  let s = raw.replace(/\s+/g, ' ')
  s = s.replace(/(^|\s)(د|أ\s?د|ا\s?د)\.(?=\S)/gi, ' ')
  s = s.replace(/(^|\s)(dr|prof)\.(?=\S)/gi, ' ')
  const re = new RegExp(`(^|\\s)(${TITLE})(?=\\s|$)`, 'gi')
  s = s.replace(re, ' ').replace(re, ' ')
  s = s.replace(/[^ء-يA-Za-z ]/g, '')
  return s.replace(/\s+/g, ' ').trim()
}

/** Arabic letters unified for the duplicate check only. */
export function normName(raw: string): string {
  return cleanName(raw).replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').toLowerCase()
}

export function nameProblem(raw: string, label = 'Name'): string | null {
  const c = cleanName(raw)
  if (!c) return `${label} is required`
  if (c.split(' ').length < 2) return `${label} must have at least first and second name`
  if (/[ء-ي]/.test(c) && /[A-Za-z]/.test(c)) return `${label} must be all Arabic or all English`
  return null
}

export function normPhone(raw: string): string {
  return raw.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '')
}

export function phoneProblem(raw: string): string | null {
  const d = normPhone(raw)
  if (/^01[0125]\d{8}$/.test(d) || /^0[2-9]\d{7,9}$/.test(d)) return null
  return 'Phone must be an Egyptian mobile (11 digits, 010/011/012/015) or a landline with area code'
}

export function addressProblem(raw: string): string | null {
  return raw.trim().length >= 10 ? null : 'Address must be at least 10 characters'
}

export type PortalKind = 'add' | 'deactivate' | 'edit'
export const KIND_LABEL: Record<PortalKind, string> = { add: 'New account', deactivate: 'Deactivate', edit: 'Edit data' }

export type PortalStatus = 'draft' | 'under_manager' | 'edit_requested' | 'under_sfe' | 'in_progress' | 'completed' | 'rejected'
export const STATUS_LABEL: Record<PortalStatus, string> = {
  draft: 'Draft',
  under_manager: 'Under Review (Manager)',
  edit_requested: 'Edit Requested',
  under_sfe: 'Under Review (SFE)',
  in_progress: 'In Progress',
  completed: 'Completed',
  rejected: 'Rejected',
}
export type StatusTone = 'neutral' | 'warning' | 'success' | 'danger' | 'info' | 'accent'
export const STATUS_TONE: Record<PortalStatus, StatusTone> = {
  draft: 'neutral', under_manager: 'warning', edit_requested: 'accent', under_sfe: 'info', in_progress: 'info', completed: 'success', rejected: 'danger',
}
export const ACCOUNT_TYPES = ['Clinics', 'Poly Clinics', 'Hospitals', 'AM Center', 'Pharmacy', 'Distributors']

export interface FieldCfg { account_type: string; field: string; visible: boolean; required: boolean; label: string | null }
/** Field config of one account type (defaults: visible, optional). */
export function fieldMap(all: FieldCfg[], type: string): Record<string, { visible: boolean; required: boolean; label: string }> {
  const out: Record<string, { visible: boolean; required: boolean; label: string }> = {}
  for (const f of all) if (f.account_type === type) out[f.field] = { visible: f.visible, required: f.required, label: f.label ?? f.field }
  return out
}

export function countByStatus<T extends { status: string }>(rows: T[]): Record<string, number> {
  const o: Record<string, number> = {}
  for (const r of rows) o[r.status] = (o[r.status] ?? 0) + 1
  return o
}

/** account_types.name as stored on doctors (filter of the Deactivate / Edit search). */
export const DOCTOR_TYPES = ['Clinics', 'Poly Clinics', 'Hospital', 'AM Center', 'Pharmacy', 'Distributors']
export const GROUP_TYPES = ['Poly Clinics', 'AM Center', 'Hospitals']
export const POLY_PREFIXES = ['مركز', 'مستشفى', 'مستوصف']
export const AM_PREFIXES = ['تعاقد', 'مركز']

/** Account name of Poly Clinics / AM Center / Hospitals (mirrors portal_save_item). */
export function composeAccountName(type: string, prefix: string, base: string, mode: 'name' | 'clinic', dept: string): string {
  const b = base.replace(/\s+/g, ' ').trim()
  if (!b) return ''
  const acc = `${type === 'Hospitals' ? 'مستشفى' : prefix} ${b}`
  return mode === 'clinic' && dept ? `عيادة ${dept} ${acc}` : acc
}
