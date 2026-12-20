import type { SupabaseClient, User } from "@supabase/supabase-js"
import { getSupabaseBrowserClient } from "./client"
import { normalizePhone, phoneToEmail } from "./phone"
import { notifyProfileUpdated } from "./use-session"

export type AccountType = "customer" | "worker" | "business"

export function friendlyAuthError(message: string) {
  if (/invalid login credentials/i.test(message)) return "Phone number or password is not correct."
  if (/already registered|already exists/i.test(message)) return "An account with this phone number already exists."
  if (/password should be at least/i.test(message)) return "Use a password with at least 6 characters."
  if (/rate limit/i.test(message)) return "Too many attempts. Please wait a moment and try again."
  return message
}

export function accountTypeForUser(user: User | null | undefined): AccountType {
  const value = user?.user_metadata?.account_type
  return value === "worker" || value === "business" ? value : "customer"
}

export async function signInWithPhone(client: SupabaseClient, phone: string, password: string) {
  const { data, error } = await client.auth.signInWithPassword({ email: phoneToEmail(phone), password })
  if (error) throw new Error(friendlyAuthError(error.message))
  return data.user
}

/**
 * Creates the account through the trusted server route (confirmed email, no
 * OTP/SMS), then signs the user in with phone + password.
 */
export async function registerWithPhone(input: { phone: string; password: string; name?: string; accountType: AccountType }) {
  const response = await fetch("/api/auth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      phone: normalizePhone(input.phone),
      password: input.password,
      name: input.name ?? "",
      accountType: input.accountType,
    }),
  })
  const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null
  if (!response.ok) throw new Error(payload?.error?.message ?? "Could not create your account.")

  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")
  return signInWithPhone(client, input.phone, input.password)
}

export async function completePhoneOnboarding(
  client: SupabaseClient,
  input: { name: string; category: string; neighborhood: string; accountType: AccountType },
) {
  const { data } = await client.auth.getUser()
  const user = data.user
  if (!user) return

  await client.from("profiles").update({ full_name: input.name, neighborhood: input.neighborhood }).eq("id", user.id)

  if (input.accountType === "worker") {
    await client.from("workers").upsert({
      id: user.id,
      display_name: input.name,
      headline: input.category,
      category: input.category,
      location: input.neighborhood,
      about: `Lives and works around ${input.neighborhood || "Adama"}.`,
    })
  } else if (input.accountType === "business") {
    await client.from("businesses").upsert({
      id: user.id,
      name: input.name,
      industry: input.category,
      neighborhood: input.neighborhood,
    })
  }

  notifyProfileUpdated()
}
