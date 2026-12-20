"use client"

import useSWR from "swr"
import type { Category, MarketplaceService, Worker } from "@/lib/carava-data"
import { getSupabaseBrowserClient } from "./client"

export type MarketplaceData = {
  workers: Worker[]
  services: MarketplaceService[]
  categories: Category[]
  workerIds: Record<string, string>
}

type WorkerRow = {
  id: string
  legacy_demo_id: string | null
  display_name: string
  headline: string
  category: string | null
  location: string | null
  hourly_rate_minor: number
  experience_years: number
  verified: boolean
  available: boolean
  languages: string[]
  skills: string[]
  about: string
  initials: string
  rating: number | string
  review_count: number
  joined_at: string
}

type ServiceRow = {
  id: string
  legacy_demo_id: string | null
  provider_id: string
  title: string
  category: string
  price_minor: number
  unit: string
  rating: number | string
  location: string | null
}

type CategoryRow = { id: string; name: string; description: string; icon: string | null; parent_id: string | null }

function initialsFrom(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("")
}

async function fetchMarketplace(): Promise<MarketplaceData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: workerRows, error: workersError }, { data: serviceRows }, { data: categoryRows }] = await Promise.all([
    client
      .from("workers")
      .select("id, legacy_demo_id, display_name, headline, category, location, hourly_rate_minor, experience_years, verified, available, languages, skills, about, initials, rating, review_count, joined_at")
      .order("rating", { ascending: false }),
    client.from("services").select("id, legacy_demo_id, provider_id, title, category, price_minor, unit, rating, location").eq("active", true),
    client.from("categories").select("id, name, description, icon, parent_id").eq("active", true).order("sort_order"),
  ])
  if (workersError) throw new Error(workersError.message)

  const workerIds: Record<string, string> = {}
  const uuidToDisplay: Record<string, string> = {}
  const uuidToName: Record<string, string> = {}

  const workers = ((workerRows ?? []) as WorkerRow[]).map((row) => {
    const displayId = row.legacy_demo_id ?? row.id
    workerIds[displayId] = row.id
    uuidToDisplay[row.id] = displayId
    uuidToName[row.id] = row.display_name
    return {
      id: displayId,
      userId: row.id,
      name: row.display_name,
      headline: row.headline,
      category: row.category ?? "",
      location: row.location ?? "",
      rating: Number(row.rating),
      reviewCount: row.review_count,
      hourlyRate: Math.round(row.hourly_rate_minor / 100),
      experience: row.experience_years,
      verified: row.verified,
      available: row.available,
      languages: row.languages ?? [],
      skills: row.skills ?? [],
      about: row.about,
      initials: row.initials || initialsFrom(row.display_name),
      joinedAt: row.joined_at?.slice(0, 10),
    } satisfies Worker
  })

  const services = ((serviceRows ?? []) as ServiceRow[]).map((row) => ({
    id: row.legacy_demo_id ?? row.id,
    title: row.title,
    category: row.category,
    provider: uuidToName[row.provider_id] ?? "Carava professional",
    providerId: uuidToDisplay[row.provider_id] ?? row.provider_id,
    price: Math.round(row.price_minor / 100),
    unit: row.unit,
    rating: Number(row.rating),
    location: row.location ?? "",
  }))

  const categoryRowsAll = (categoryRows ?? []) as CategoryRow[]
  const categories = categoryRowsAll
    .filter((row) => !row.parent_id)
    .map((parent) => {
      const subcategories = categoryRowsAll.filter((row) => row.parent_id === parent.id).map((row) => row.name)
      return {
        id: parent.id,
        name: parent.name,
        description: parent.description,
        icon: parent.icon ?? "",
        count: workers.filter((worker) => subcategories.includes(worker.category)).length,
        subcategories,
      } satisfies Category
    })

  return { workers, services, categories, workerIds }
}

/** Public marketplace catalog from Supabase (workers, services, categories). */
export function useSupabaseMarketplace(enabled: boolean) {
  const { data } = useSWR<MarketplaceData>(enabled ? "carava-marketplace" : null, fetchMarketplace, {
    revalidateOnFocus: false,
  })
  return data
}
