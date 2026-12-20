"use client"

import { useCallback } from "react"
import useSWR from "swr"
import type { ApplicationRecord, EmploymentType, Job } from "@/lib/carava-data"
import { getSupabaseBrowserClient } from "./client"

type JobRow = {
  id: string
  legacy_demo_id: string | null
  title: string
  company: string
  category: string
  location: string | null
  employment_type: string | null
  salary_text: string | null
  description: string
  moderation_status: "pending" | "approved" | "rejected"
  applicants_count: number
  verified: boolean
  business_id: string | null
  owner_id: string | null
  created_at: string
}

type ApplicationRow = {
  id: string
  job_id: string
  worker_id: string
  employer: string
  stage: ApplicationRecord["stage"]
  submitted_at: string
}

type JobsData = {
  jobs: Job[]
  applications: ApplicationRecord[]
  jobUuids: Record<string, string>
}

function timeAgo(value: string) {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 60000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hours ago`
  const days = Math.round(hours / 24)
  return days === 1 ? "Yesterday" : `${days} days ago`
}

async function fetchJobs(): Promise<JobsData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: jobRows, error: jobsError }, { data: applicationRows, error: applicationsError }] = await Promise.all([
    client
      .from("jobs")
      .select("id, legacy_demo_id, title, company, category, location, employment_type, salary_text, description, moderation_status, applicants_count, verified, business_id, owner_id, created_at")
      .order("created_at", { ascending: false }),
    client.from("applications").select("id, job_id, worker_id, employer, stage, submitted_at").order("submitted_at", { ascending: false }),
  ])
  if (jobsError) throw new Error(jobsError.message)
  if (applicationsError) throw new Error(applicationsError.message)

  const jobUuids: Record<string, string> = {}
  const uuidToDisplay: Record<string, string> = {}
  const jobs = ((jobRows ?? []) as JobRow[]).map((row) => {
    const displayId = row.legacy_demo_id ?? row.id
    jobUuids[displayId] = row.id
    uuidToDisplay[row.id] = displayId
    return {
      id: displayId,
      moderationStatus: row.moderation_status,
      title: row.title,
      businessId: row.business_id ?? undefined,
      ownerId: row.owner_id ?? undefined,
      company: row.company,
      category: row.category,
      location: row.location ?? "",
      type: (row.employment_type ?? "One-time") as EmploymentType,
      salary: row.salary_text ?? "",
      posted: timeAgo(row.created_at),
      description: row.description,
      applicants: row.applicants_count,
      verified: row.verified,
    } satisfies Job
  })

  const applications = ((applicationRows ?? []) as ApplicationRow[]).map((row) => ({
    id: row.id,
    jobId: uuidToDisplay[row.job_id] ?? row.job_id,
    workerId: row.worker_id,
    employer: row.employer,
    stage: row.stage,
    submittedAt: row.submitted_at,
  }))

  return { jobs, applications, jobUuids }
}

export function useSupabaseJobs(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<JobsData>(enabled ? ["carava-jobs", userId ?? "anon"] : null, fetchJobs, {
    revalidateOnFocus: false,
    onError: (error) => console.error("Could not load Supabase jobs", error),
  })

  const applyToJob = useCallback(
    async (job: Job) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to apply for a role.")
      const jobUuid = data?.jobUuids[job.id]
      if (!jobUuid) throw new Error("That role is no longer available.")

      const { error } = await client.from("applications").insert({
        job_id: jobUuid,
        worker_id: userId,
        employer: job.company,
        stage: "submitted",
      })
      if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "You already applied for this role." : error.message)
      await mutate()
    },
    [data?.jobUuids, mutate, userId],
  )

  const updateApplicationStage = useCallback(
    async (id: string, stage: ApplicationRecord["stage"]) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.from("applications").update({ stage }).eq("id", id)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const createJob = useCallback(
    async (input: { title: string; description: string; category: string; company: string }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to post a role.")
      const { error } = await client.from("jobs").insert({
        owner_id: userId,
        title: input.title,
        description: input.description,
        category: input.category,
        company: input.company,
        location: "Adama",
      })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const updateJob = useCallback(
    async (id: string, title: string, description: string, category?: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const jobUuid = data?.jobUuids[id]
      if (!jobUuid) throw new Error("That role is no longer available.")
      const { error } = await client
        .from("jobs")
        .update({ title, description, ...(category ? { category } : {}) })
        .eq("id", jobUuid)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [data?.jobUuids, mutate],
  )

  return {
    jobs: data?.jobs ?? null,
    applications: data?.applications ?? null,
    applyToJob,
    createJob,
    updateApplicationStage,
    updateJob,
    reload: mutate,
  }
}
