"use client"

import { useCallback, useEffect } from "react"
import useSWR from "swr"
import type { DemoBooking, Worker } from "@/lib/carava-data"
import { getSupabaseBrowserClient } from "./client"

const statusToDb: Record<DemoBooking["status"], string> = {
  Requested: "requested",
  Confirmed: "confirmed",
  "In progress": "in_progress",
  "Completion submitted": "completion_submitted",
  Completed: "completed",
  Cancelled: "cancelled",
  "Reschedule requested": "reschedule_requested",
}

const dbToStatus: Record<string, DemoBooking["status"]> = Object.fromEntries(
  Object.entries(statusToDb).map(([demo, db]) => [db, demo as DemoBooking["status"]]),
)

type BookingRow = {
  id: string
  reference: string
  customer_id: string
  worker_id: string | null
  service_title: string
  details: string | null
  scheduled_date: string | null
  schedule: string | null
  completion_evidence: string | null
  status: string
  amount_minor: number
  worker_name: string
  customer_name: string
}

type WorkerRow = { id: string; legacy_demo_id: string | null; display_name: string }

type BookingsData = {
  bookings: DemoBooking[]
  workerIds: Record<string, string>
  referenceIds: Record<string, string>
  unreadNotifications: number
}

export type CreateBookingInput = {
  worker: Worker
  serviceTitle: string
  date: string
  schedule: string
  details: string
  amount: number
  customerName: string
}

type BookingUpdate = Partial<Pick<DemoBooking, "date" | "schedule" | "details" | "completionEvidence">>

async function fetchBookings([, userId]: [string, string]): Promise<BookingsData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: rows, error }, { data: workers }, { count: unread }] = await Promise.all([
    client
      .from("bookings")
      .select("id, reference, customer_id, worker_id, service_title, details, scheduled_date, schedule, completion_evidence, status, amount_minor, worker_name, customer_name")
      .order("created_at", { ascending: false }),
    client.from("workers").select("id, legacy_demo_id, display_name"),
    client.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("read", false),
  ])
  if (error) throw new Error(error.message)

  const workerIds: Record<string, string> = {}
  for (const worker of (workers ?? []) as WorkerRow[]) {
    if (!worker.legacy_demo_id) continue
    workerIds[worker.legacy_demo_id] = worker.id
  }

  const referenceIds: Record<string, string> = {}
  const bookings = ((rows ?? []) as BookingRow[]).map((row) => {
    referenceIds[row.reference] = row.id
    return {
      id: row.reference,
      worker: row.worker_name || "Professional",
      workerId: row.worker_id ?? undefined,
      customer: row.customer_name || undefined,
      service: row.service_title,
      details: row.details ?? undefined,
      date: row.scheduled_date ?? "",
      schedule: row.schedule ?? undefined,
      completionEvidence: row.completion_evidence ?? undefined,
      status: dbToStatus[row.status] ?? "Requested",
      amount: Math.round(row.amount_minor / 100),
    } satisfies DemoBooking
  })

  return { bookings, workerIds, referenceIds, unreadNotifications: unread ?? 0 }
}

/**
 * Supabase-backed bookings for the signed-in user. RLS scopes rows to the
 * customer, the worker, or an admin. Demo mode keeps using browser storage.
 */
export function useSupabaseBookings(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<BookingsData>(enabled && userId ? ["carava-bookings", userId] : null, fetchBookings, {
    revalidateOnFocus: false,
    onError: (error) => console.error("Could not load Supabase bookings", error),
  })

  useEffect(() => {
    const client = getSupabaseBrowserClient()
    if (!enabled || !userId || !client) return
    const channel = client
      .channel(`carava-bookings-${userId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () => { void mutate() })
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => { void mutate() })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [enabled, mutate, userId])

  const createBooking = useCallback(
    async (input: CreateBookingInput) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to request a booking.")
      let workerId = data?.workerIds[input.worker.id] ?? (/^[0-9a-f-]{36}$/i.test(input.worker.id) ? input.worker.id : undefined)
      if (!workerId) {
        // The worker map may not have loaded yet on a fresh page.
        const { data: workerRow, error: workerError } = await client
          .from("workers")
          .select("id")
          .eq("legacy_demo_id", input.worker.id)
          .maybeSingle()
        if (workerError) throw new Error(workerError.message)
        workerId = workerRow?.id
      }
      if (!workerId) throw new Error("This professional is not connected to a live account yet.")

      const { error } = await client.from("bookings").insert({
        customer_id: userId,
        worker_id: workerId,
        service_title: input.serviceTitle,
        details: input.details,
        scheduled_date: input.date || null,
        schedule: input.schedule || null,
        amount_minor: Math.round(input.amount * 100),
        worker_name: input.worker.name,
        customer_name: input.customerName,
      })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [data?.workerIds, mutate, userId],
  )

  const transitionBooking = useCallback(
    async (reference: string, status: DemoBooking["status"], update: BookingUpdate = {}) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const bookingId = data?.referenceIds[reference]
      if (!bookingId) throw new Error("Booking not found.")

      const { error } = await client.rpc("transition_booking", {
        p_booking_id: bookingId,
        p_next_status: statusToDb[status],
        p_note: status === "Cancelled" ? update.details ?? null : null,
        p_scheduled_date: update.date || null,
        p_schedule: update.schedule || null,
        p_details: status === "Cancelled" ? null : update.details || null,
        p_completion_evidence: update.completionEvidence || null,
      })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [data?.referenceIds, mutate],
  )

  return {
    bookings: data?.bookings ?? null,
    unreadNotifications: data?.unreadNotifications ?? 0,
    createBooking,
    transitionBooking,
    reload: mutate,
  }
}

