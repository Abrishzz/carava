"use client"

import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type LivePayment = {
  id: string
  bookingRef: string
  title: string
  counterparty: string
  amount: number
  status: "pending" | "completed" | "refunded"
  date: string
  role: "payer" | "payee"
}

type PaymentRow = {
  id: string
  booking_id: string | null
  payer_id: string | null
  payee_id: string | null
  amount_minor: number
  status: LivePayment["status"]
  created_at: string
  booking: {
    reference: string
    service_title: string
    worker_name: string
    customer_name: string
    scheduled_date: string | null
  } | null
}

async function fetchPayments([, userId]: [string, string]): Promise<LivePayment[]> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const { data, error } = await client
    .from("payments")
    .select("id, booking_id, payer_id, payee_id, amount_minor, status, created_at, booking:bookings(reference, service_title, worker_name, customer_name, scheduled_date)")
    .order("created_at", { ascending: false })
  if (error) throw new Error(error.message)

  return ((data ?? []) as unknown as PaymentRow[]).map((row) => ({
    id: row.id,
    bookingRef: row.booking?.reference ?? row.booking_id ?? "Payment",
    title: row.booking?.service_title ?? "Service booking",
    counterparty: row.payer_id === userId
      ? row.booking?.worker_name || "Professional"
      : row.booking?.customer_name || "Customer",
    amount: Math.round(row.amount_minor / 100),
    status: row.status,
    date: row.booking?.scheduled_date ?? row.created_at.slice(0, 10),
    role: row.payer_id === userId ? "payer" : "payee",
  }))
}

/** Mock ledger entries visible to the signed-in customer or worker. */
export function useSupabasePayments(enabled: boolean, userId: string | undefined) {
  const { data } = useSWR<LivePayment[]>(enabled && userId ? ["carava-payments", userId] : null, fetchPayments, {
    revalidateOnFocus: false,
  })
  return data ?? null
}
