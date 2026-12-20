"use client"

import { getSupabaseBrowserClient } from "./client"

function clientOrThrow() {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")
  return client
}

export async function submitSupportRequest(input: { name: string; email: string; body: string; userId?: string }) {
  const client = clientOrThrow()
  const { error } = await client.from("support_requests").insert({
    name: input.name,
    email: input.email,
    body: input.body,
    user_id: input.userId ?? null,
  })
  if (error) throw new Error(error.message)
}

export async function submitProfileReport(input: { reportedName: string; reason: string; reporterId?: string; reportedProfileId?: string }) {
  const client = clientOrThrow()
  const { error } = await client.from("profile_reports").insert({
    reported_name: input.reportedName,
    reason: input.reason,
    reporter_id: input.reporterId ?? null,
    reported_profile_id: input.reportedProfileId ?? null,
  })
  if (error) throw new Error(error.message)
}
