export const PHONE_EMAIL_DOMAIN = "example.com"

export function phoneDigits(phone: string) {
  return phone.replace(/\D/g, "")
}

/** Canonical E.164-ish form used in metadata and the profiles table. */
export function normalizePhone(phone: string) {
  const digits = phoneDigits(phone)
  // Ethiopian local format (09xx xxx xxx / 07xx xxx xxx) -> +251...
  if (digits.length === 10 && digits.startsWith("0")) return `+251${digits.slice(1)}`
  return `+${digits}`
}

function canonicalDigits(phone: string) {
  return phoneDigits(normalizePhone(phone))
}

/**
 * Supabase's free plan has no SMS provider, so phone accounts use a
 * deterministic internal email. The real phone number lives in user metadata
 * and public.profiles. No email is ever sent to this address because accounts
 * are created with the admin API with email_confirm: true.
 */
export function phoneToEmail(phone: string) {
  return `p${canonicalDigits(phone)}@${PHONE_EMAIL_DOMAIN}`
}

export function isValidPhone(phone: string) {
  const digits = phoneDigits(phone)
  return digits.length >= 9 && digits.length <= 15
}
