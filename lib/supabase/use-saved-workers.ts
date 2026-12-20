"use client"

import { useCallback } from "react"
import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

type SavedData = { savedIds: string[]; slugToUuid: Record<string, string> }

async function fetchSaved([, userId]: [string, string]): Promise<SavedData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: saved, error }, { data: workers }] = await Promise.all([
    client.from("saved_workers").select("worker_id").eq("customer_id", userId),
    client.from("workers").select("id, legacy_demo_id"),
  ])
  if (error) throw new Error(error.message)

  const slugToUuid: Record<string, string> = {}
  const uuidToSlug: Record<string, string> = {}
  for (const worker of (workers ?? []) as { id: string; legacy_demo_id: string | null }[]) {
    if (!worker.legacy_demo_id) continue
    slugToUuid[worker.legacy_demo_id] = worker.id
    uuidToSlug[worker.id] = worker.legacy_demo_id
  }

  return {
    slugToUuid,
    savedIds: ((saved ?? []) as { worker_id: string }[]).map((row) => uuidToSlug[row.worker_id] ?? row.worker_id),
  }
}

export function useSupabaseSavedWorkers(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<SavedData>(enabled && userId ? ["carava-saved-workers", userId] : null, fetchSaved, {
    revalidateOnFocus: false,
  })

  const toggleSaved = useCallback(
    async (workerId: string) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to save professionals.")
      let workerUuid = data?.slugToUuid[workerId] ?? (/^[0-9a-f-]{36}$/i.test(workerId) ? workerId : undefined)
      if (!workerUuid) {
        const { data: workerRow, error: workerError } = await client.from("workers").select("id").eq("legacy_demo_id", workerId).maybeSingle()
        if (workerError) throw new Error(workerError.message)
        workerUuid = workerRow?.id
      }
      if (!workerUuid) throw new Error("This professional is not connected to a live account yet.")
      const isSaved = data?.savedIds.includes(workerId)

      const { error } = isSaved
        ? await client.from("saved_workers").delete().eq("customer_id", userId).eq("worker_id", workerUuid)
        : await client.from("saved_workers").insert({ customer_id: userId, worker_id: workerUuid })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [data, mutate, userId],
  )

  return {
    savedIds: data?.savedIds ?? null,
    toggleSaved,
    reload: mutate,
  }
}
