"use client"

import { useCallback } from "react"
import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type SupabaseProfileData = {
  id: string
  fullName: string
  headline: string
  about: string
  neighborhood: string
  locale: string
  preferences: Record<string, boolean>
  business: {
    name: string
    industry: string | null
    neighborhood: string | null
    verified: boolean
    description: string
    website: string | null
  } | null
  verification: {
    id: string
    kind: string
    status: string
    note: string | null
    reason: string | null
    createdAt: string
  } | null
  worker: {
    headline: string
    category: string | null
    skills: string[]
    languages: string[]
    hourlyRateMinor: number
    available: boolean
    availabilityDays: string[]
    about: string
  } | null
}

type ProfileRow = {
  id: string
  full_name: string
  headline: string | null
  about: string | null
  neighborhood: string | null
  locale: string
  preferences: Record<string, boolean> | null
}

type WorkerRow = {
  headline: string
  category: string | null
  skills: string[]
  languages: string[]
  hourly_rate_minor: number
  available: boolean
  availability_days: string[]
  about: string
}

type BusinessRow = {
  name: string
  industry: string | null
  neighborhood: string | null
  verified: boolean
  description: string
  website: string | null
}

type VerificationRow = { id: string; kind: string; status: string; note: string | null; review_reason: string | null; created_at: string }

async function fetchProfile([, userId]: [string, string]): Promise<SupabaseProfileData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: profile, error }, { data: worker }, { data: business }, { data: verification }] = await Promise.all([
    client.from("profiles").select("id, full_name, headline, about, neighborhood, locale, preferences").eq("id", userId).maybeSingle(),
    client
      .from("workers")
      .select("headline, category, skills, languages, hourly_rate_minor, available, availability_days, about")
      .eq("id", userId)
      .maybeSingle(),
    client.from("businesses").select("name, industry, neighborhood, verified, description, website").eq("id", userId).maybeSingle(),
    client.from("verification_requests").select("id, kind, status, note, review_reason, created_at").eq("user_id", userId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ])
  if (error) throw new Error(error.message)
  if (!profile) throw new Error("Profile not found.")

  const row = profile as ProfileRow
  const workerRow = worker as WorkerRow | null
  const businessRow = business as BusinessRow | null
  const verificationRow = verification as VerificationRow | null
  return {
    id: row.id,
    fullName: row.full_name ?? "",
    headline: row.headline ?? "",
    about: row.about ?? "",
    neighborhood: row.neighborhood ?? "",
    locale: row.locale ?? "am",
    preferences: row.preferences ?? {},
    business: businessRow
      ? {
          name: businessRow.name,
          industry: businessRow.industry,
          neighborhood: businessRow.neighborhood,
          verified: businessRow.verified,
          description: businessRow.description,
          website: businessRow.website,
        }
      : null,
    verification: verificationRow
      ? {
          id: verificationRow.id,
          kind: verificationRow.kind,
          status: verificationRow.status,
          note: verificationRow.note,
          reason: verificationRow.review_reason,
          createdAt: verificationRow.created_at,
        }
      : null,
    worker: workerRow
      ? {
          headline: workerRow.headline,
          category: workerRow.category,
          skills: workerRow.skills ?? [],
          languages: workerRow.languages ?? [],
          hourlyRateMinor: workerRow.hourly_rate_minor,
          available: workerRow.available,
          availabilityDays: workerRow.availability_days ?? [],
          about: workerRow.about,
        }
      : null,
  }
}

export function useSupabaseProfile(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<SupabaseProfileData>(enabled && userId ? ["carava-profile", userId] : null, fetchProfile, {
    revalidateOnFocus: false,
  })

  const saveProfile = useCallback(
    async (patch: { fullName?: string; headline?: string; about?: string; neighborhood?: string; locale?: string; preferences?: Record<string, boolean> }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to update your profile.")
      const fields: Record<string, unknown> = {}
      if (patch.fullName !== undefined) fields.full_name = patch.fullName
      if (patch.headline !== undefined) fields.headline = patch.headline
      if (patch.about !== undefined) fields.about = patch.about
      if (patch.neighborhood !== undefined) fields.neighborhood = patch.neighborhood
      if (patch.locale !== undefined) fields.locale = patch.locale
      if (patch.preferences !== undefined) fields.preferences = patch.preferences
      if (!Object.keys(fields).length) return

      const { error } = await client.from("profiles").update(fields).eq("id", userId)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const saveWorker = useCallback(
    async (patch: {
      headline?: string
      category?: string
      skills?: string[]
      hourlyRateMinor?: number
      available?: boolean
      availabilityDays?: string[]
      about?: string
    }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to update your worker profile.")
      const fields: Record<string, unknown> = { id: userId }
      if (patch.headline !== undefined) fields.headline = patch.headline
      if (patch.category !== undefined) fields.category = patch.category
      if (patch.skills !== undefined) fields.skills = patch.skills
      if (patch.hourlyRateMinor !== undefined) fields.hourly_rate_minor = patch.hourlyRateMinor
      if (patch.available !== undefined) fields.available = patch.available
      if (patch.availabilityDays !== undefined) fields.availability_days = patch.availabilityDays
      if (patch.about !== undefined) fields.about = patch.about

      const { error } = await client.from("workers").upsert(fields)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const saveBusiness = useCallback(
    async (patch: { name?: string; industry?: string; neighborhood?: string; description?: string; website?: string }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to update your business profile.")
      const fields: Record<string, unknown> = { id: userId }
      if (patch.name !== undefined) fields.name = patch.name
      if (patch.industry !== undefined) fields.industry = patch.industry
      if (patch.neighborhood !== undefined) fields.neighborhood = patch.neighborhood
      if (patch.description !== undefined) fields.description = patch.description
      if (patch.website !== undefined) fields.website = patch.website

      const { error } = await client.from("businesses").upsert(fields)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const requestVerification = useCallback(
    async (kind: "worker" | "business", note: string) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to request verification.")
      const { error } = await client.from("verification_requests").insert({ user_id: userId, kind, note })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  return { data, saveProfile, saveWorker, saveBusiness, requestVerification, reload: mutate }
}
