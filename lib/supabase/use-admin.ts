"use client"

import { useCallback } from "react"
import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type AdminUser = { id: string; phone: string | null; fullName: string; role: string; status: string; createdAt: string }
export type AdminJob = { id: string; title: string; company: string; category: string; moderationStatus: string; moderationReason: string | null; createdAt: string }
export type AdminAudit = { id: number; action: string; entityType: string; entityId: string | null; reason: string | null; actorId: string | null; createdAt: string }
export type AdminVerification = { id: string; userId: string; kind: string; status: string; note: string | null; documentCount: number; reviewReason: string | null; createdAt: string }
export type AdminSupport = { id: string; name: string; email: string; subject: string; body: string; status: string; createdAt: string }
export type AdminReport = { id: string; reportedName: string; reason: string; status: string; createdAt: string }
export type AdminPayment = { id: string; bookingRef: string; amount: number; status: string; createdAt: string }
export type AdminDispute = { id: string; subject: string; details: string | null; status: string; resolution: string | null; createdAt: string }
export type AdminSetting = { key: string; value: Record<string, unknown>; updatedAt: string }

type AdminData = {
  users: AdminUser[]
  jobs: AdminJob[]
  auditLogs: AdminAudit[]
  verifications: AdminVerification[]
  supportRequests: AdminSupport[]
  profileReports: AdminReport[]
  payments: AdminPayment[]
  disputes: AdminDispute[]
  settings: AdminSetting[]
}

async function fetchAdmin(): Promise<AdminData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: profiles, error }, { data: jobs }, { data: auditLogs }, { data: verifications }, { data: supportRequests }, { data: profileReports }, { data: payments }, { data: disputes }, { data: settings }] = await Promise.all([
    client.from("profiles").select("id, phone, full_name, role, status, created_at").order("created_at", { ascending: false }),
    client.from("jobs").select("id, title, company, category, moderation_status, moderation_reason, created_at").order("created_at", { ascending: false }),
    client.from("audit_logs").select("id, action, entity_type, entity_id, reason, created_at, actor_id").order("created_at", { ascending: false }).limit(100),
    client.from("verification_requests").select("id, user_id, kind, status, note, documents, review_reason, created_at").order("created_at", { ascending: false }),
    client.from("support_requests").select("id, name, email, subject, body, status, created_at").order("created_at", { ascending: false }),
    client.from("profile_reports").select("id, reported_name, reason, status, created_at").order("created_at", { ascending: false }),
    client.from("payments").select("id, amount_minor, status, created_at, booking:bookings(reference)").order("created_at", { ascending: false }),
    client.from("disputes").select("id, subject, details, status, resolution, created_at").order("created_at", { ascending: false }),
    client.from("platform_settings").select("key, value, updated_at").order("key"),
  ])
  if (error) throw new Error(error.message)

  return {
    users: (profiles ?? []).map((row) => ({ id: row.id, phone: row.phone, fullName: row.full_name, role: row.role, status: row.status, createdAt: row.created_at })),
    jobs: (jobs ?? []).map((row) => ({ id: row.id, title: row.title, company: row.company, category: row.category, moderationStatus: row.moderation_status, moderationReason: row.moderation_reason, createdAt: row.created_at })),
    auditLogs: (auditLogs ?? []).map((row) => ({ id: row.id, action: row.action, entityType: row.entity_type, entityId: row.entity_id, reason: row.reason, actorId: row.actor_id, createdAt: row.created_at })),
    verifications: (verifications ?? []).map((row) => ({ id: row.id, userId: row.user_id, kind: row.kind, status: row.status, note: row.note, documentCount: (row.documents ?? []).length, reviewReason: row.review_reason, createdAt: row.created_at })),
    supportRequests: (supportRequests ?? []).map((row) => ({ id: row.id, name: row.name, email: row.email, subject: row.subject, body: row.body, status: row.status, createdAt: row.created_at })),
    profileReports: (profileReports ?? []).map((row) => ({ id: row.id, reportedName: row.reported_name, reason: row.reason, status: row.status, createdAt: row.created_at })),
    payments: (payments ?? []).map((row) => ({ id: row.id, bookingRef: (row.booking as { reference?: string } | null)?.reference ?? "Payment", amount: Math.round(row.amount_minor / 100), status: row.status, createdAt: row.created_at })),
    disputes: (disputes ?? []).map((row) => ({ id: row.id, subject: row.subject, details: row.details, status: row.status, resolution: row.resolution, createdAt: row.created_at })),
    settings: (settings ?? []).map((row) => ({ key: row.key, value: row.value, updatedAt: row.updated_at })),
  }
}

/** Admin-only queues: users, job moderation, audit logs (RLS enforced). */
export function useSupabaseAdmin(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<AdminData>(enabled && userId ? ["carava-admin", userId] : null, fetchAdmin, {
    revalidateOnFocus: false,
  })

  const moderateJob = useCallback(
    async (jobId: string, status: "approved" | "rejected", reason: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("admin_set_job_moderation", { p_job_id: jobId, p_status: status, p_reason: reason })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const setUserStatus = useCallback(
    async (targetId: string, status: "active" | "suspended", reason: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("admin_set_user_status", { p_user_id: targetId, p_status: status, p_reason: reason })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const reviewVerification = useCallback(
    async (requestId: string, status: "verified" | "rejected", reason: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("admin_review_verification", { p_request_id: requestId, p_status: status, p_reason: reason })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const updateSupport = useCallback(
    async (kind: "support" | "report", id: string, status: "in_review" | "resolved", note: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("admin_update_support", { p_kind: kind, p_id: id, p_status: status, p_note: note })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const setPaymentStatus = useCallback(
    async (id: string, status: "completed" | "refunded", reason: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("admin_set_payment_status", { p_payment_id: id, p_status: status, p_reason: reason })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const resolveDispute = useCallback(
    async (id: string, status: "in_review" | "resolved", resolution: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("admin_resolve_dispute", { p_dispute_id: id, p_status: status, p_resolution: resolution })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const updateSetting = useCallback(
    async (key: string, value: Record<string, unknown>, reason: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("admin_update_platform_setting", { p_key: key, p_value: value, p_reason: reason })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  return {
    users: data?.users ?? [],
    jobs: data?.jobs ?? [],
    auditLogs: data?.auditLogs ?? [],
    verifications: data?.verifications ?? [],
    supportRequests: data?.supportRequests ?? [],
    profileReports: data?.profileReports ?? [],
    payments: data?.payments ?? [],
    disputes: data?.disputes ?? [],
    settings: data?.settings ?? [],
    moderateJob,
    setUserStatus,
    reviewVerification,
    updateSupport,
    setPaymentStatus,
    resolveDispute,
    updateSetting,
    reload: mutate,
  }
}
