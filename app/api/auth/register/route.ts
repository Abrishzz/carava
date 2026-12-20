import { NextResponse } from "next/server"
import { asString, badRequest, conflict, jsonError, readJson } from "@/lib/server/http"
import { getSupabaseAdminClient } from "@/lib/supabase/server"
import { isValidPhone, normalizePhone, phoneToEmail } from "@/lib/supabase/phone"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const attempts = new Map<string, number[]>()
const WINDOW_MS = 10 * 60 * 1000
const MAX_ATTEMPTS = 5

function rateLimit(key: string) {
  const now = Date.now()
  const recent = (attempts.get(key) ?? []).filter((time) => now - time < WINDOW_MS)
  if (recent.length >= MAX_ATTEMPTS) throw badRequest("Too many sign-up attempts. Please wait a few minutes and try again.")
  recent.push(now)
  attempts.set(key, recent)
}

export async function POST(request: Request) {
  try {
    const body = await readJson(request)
    const phone = asString(body.phone, "phone")
    const password = asString(body.password, "password")
    const name = typeof body.name === "string" ? body.name.trim() : ""
    const accountType = body.accountType === "worker" || body.accountType === "business" ? body.accountType : "customer"

    if (!isValidPhone(phone)) throw badRequest("Enter a valid phone number using 9 to 15 digits.")
    if (password.length < 6) throw badRequest("Use a password with at least 6 characters.")

    const admin = getSupabaseAdminClient()
    if (!admin) throw badRequest("Supabase is not configured on this deployment.")

    rateLimit(normalizePhone(phone))

    const { data, error } = await admin.auth.admin.createUser({
      email: phoneToEmail(phone),
      password,
      email_confirm: true,
      user_metadata: { phone: normalizePhone(phone), account_type: accountType, full_name: name },
    })

    if (error) {
      if (/already/i.test(error.message)) throw conflict("An account with this phone number already exists.")
      throw badRequest(error.message)
    }

    return NextResponse.json({ ok: true, userId: data.user.id }, { status: 201 })
  } catch (error) {
    return jsonError(error)
  }
}
