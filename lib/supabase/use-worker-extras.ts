"use client"

import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type LivePortfolioItem = { workerId: string; title: string; category: string; neighborhood: string; summary: string }
export type LiveCredential = { workerId: string; name: string; issuer: string; year: string; status: string }

type ExtrasData = { portfolio: LivePortfolioItem[]; credentials: LiveCredential[] }

async function fetchExtras([, workerId]: [string, string]): Promise<ExtrasData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  let uuid = workerId
  if (!/^[0-9a-f-]{36}$/i.test(workerId)) {
    const { data: workerRow } = await client.from("workers").select("id").eq("legacy_demo_id", workerId).maybeSingle()
    if (!workerRow) return { portfolio: [], credentials: [] }
    uuid = workerRow.id
  }

  const [{ data: portfolio }, { data: credentials }] = await Promise.all([
    client.from("worker_portfolio").select("title, category, neighborhood, summary").eq("worker_id", uuid).order("created_at", { ascending: false }),
    client.from("worker_credentials").select("name, issuer, year, status").eq("worker_id", uuid).order("created_at", { ascending: false }),
  ])

  return {
    portfolio: (portfolio ?? []).map((row) => ({
      workerId,
      title: row.title,
      category: row.category ?? "",
      neighborhood: row.neighborhood ?? "",
      summary: row.summary,
    })),
    credentials: (credentials ?? []).map((row) => ({
      workerId,
      name: row.name,
      issuer: row.issuer ?? "",
      year: row.year ?? "",
      status: row.status,
    })),
  }
}

/** Public portfolio and credential records for a worker profile page. */
export function useSupabaseWorkerExtras(enabled: boolean, workerId: string | undefined) {
  const { data } = useSWR<ExtrasData>(enabled && workerId ? ["carava-worker-extras", workerId] : null, fetchExtras, {
    revalidateOnFocus: false,
  })
  return { portfolio: data?.portfolio ?? [], credentials: data?.credentials ?? [] }
}
