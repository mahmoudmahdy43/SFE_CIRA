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

/** True when the doctor name starts with a title (Dr / د. / دكتور / أ.د). */
export function hasTitlePrefix(name: string): boolean {
  return /^\s*(د\.?|دكتور|دكتورة|أ\.?\s?د\.?|ا\.?\s?د\.?|dr\.?|prof\.?)(\s|$)/i.test(name)
}

export function pinProblem(pin: string): string | null {
  if (!/^\d{4,12}$/.test(pin.trim())) return 'PIN must be 4 to 12 digits'
  return null
}

export type PortalKind = 'add' | 'deactivate' | 'edit'
export const KIND_LABEL: Record<PortalKind, string> = { add: 'New account', deactivate: 'Deactivate', edit: 'Edit' }
export const STATUS_LABEL: Record<string, string> = { pending: 'Waiting for manager', approved: 'Approved', rejected: 'Rejected', done: 'Entered' }
