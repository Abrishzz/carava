"use client"

import { useCallback } from "react"
import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type TeamRole = { id: string; name: string; description: string }
export type TeamMember = { id: string; name: string; phone: string | null; roleId: string | null; status: string; createdAt: string }
export type WorkerAssignment = { id: string; workerId: string | null; jobId: string | null; title: string; status: string; createdAt: string }

type TeamData = { roles: TeamRole[]; members: TeamMember[]; assignments: WorkerAssignment[] }

async function fetchTeam(): Promise<TeamData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: roles, error }, { data: members }, { data: assignments }] = await Promise.all([
    client.from("business_team_roles").select("id, name, description").order("created_at"),
    client.from("business_team_members").select("id, name, phone, role_id, status, created_at").order("created_at", { ascending: false }),
    client.from("worker_assignments").select("id, worker_id, job_id, title, status, created_at").order("created_at", { ascending: false }),
  ])
  if (error) throw new Error(error.message)

  return {
    roles: (roles ?? []).map((row) => ({ id: row.id, name: row.name, description: row.description })),
    members: (members ?? []).map((row) => ({ id: row.id, name: row.name, phone: row.phone, roleId: row.role_id, status: row.status, createdAt: row.created_at })),
    assignments: (assignments ?? []).map((row) => ({ id: row.id, workerId: row.worker_id, jobId: row.job_id, title: row.title, status: row.status, createdAt: row.created_at })),
  }
}

/** Business team roster and worker assignments (RLS scoped by role). */
export function useSupabaseTeam(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<TeamData>(enabled && userId ? ["carava-team", userId] : null, fetchTeam, {
    revalidateOnFocus: false,
  })

  const addRole = useCallback(
    async (name: string, description: string) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to manage your team.")
      const { error } = await client.from("business_team_roles").insert({ business_id: userId, name, description })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const addMember = useCallback(
    async (input: { name: string; phone: string; roleId: string | null }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to manage your team.")
      const { error } = await client.from("business_team_members").insert({
        business_id: userId,
        name: input.name,
        phone: input.phone || null,
        role_id: input.roleId,
      })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const setMemberStatus = useCallback(
    async (id: string, status: "active" | "removed") => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.from("business_team_members").update({ status }).eq("id", id)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  const addAssignment = useCallback(
    async (input: { workerId: string; jobId: string | null; title: string }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to assign workers.")
      const { error } = await client.from("worker_assignments").insert({
        business_id: userId,
        worker_id: input.workerId,
        job_id: input.jobId,
        title: input.title,
      })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const setAssignmentStatus = useCallback(
    async (id: string, status: "Active" | "Completed" | "Cancelled") => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.from("worker_assignments").update({ status }).eq("id", id)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  return {
    roles: data?.roles ?? [],
    members: data?.members ?? [],
    assignments: data?.assignments ?? [],
    addRole,
    addMember,
    setMemberStatus,
    addAssignment,
    setAssignmentStatus,
    reload: mutate,
  }
}
