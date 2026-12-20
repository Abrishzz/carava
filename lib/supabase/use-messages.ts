"use client"

import { useCallback, useEffect } from "react"
import useSWR from "swr"
import type { SupabaseClient } from "@supabase/supabase-js"
import { getSupabaseBrowserClient } from "./client"

export type LiveMessage = {
  id: string
  bookingRef: string | null
  author: string
  authorId: string
  body: string
  subject: string
  sentAt: string
  read: boolean
  outgoing: boolean
}

export type LiveBooking = {
  id: string
  customerId: string
  workerId: string | null
  customerName: string
  workerName: string
}

type MessagesData = { messages: LiveMessage[]; bookings: Record<string, LiveBooking> }

type MessageRow = {
  id: string
  sender_id: string
  recipient_id: string
  booking_id: string | null
  subject: string
  body: string
  read: boolean
  created_at: string
}

type BookingRow = {
  id: string
  reference: string
  customer_id: string
  worker_id: string | null
  customer_name: string
  worker_name: string
}

async function fetchMessages([, userId]: [string, string]): Promise<MessagesData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: rows, error }, { data: bookingRows }] = await Promise.all([
    client.from("messages").select("id, sender_id, recipient_id, booking_id, subject, body, read, created_at").order("created_at", { ascending: true }),
    client.from("bookings").select("id, reference, customer_id, worker_id, customer_name, worker_name"),
  ])
  if (error) throw new Error(error.message)

  const bookings: Record<string, LiveBooking> = {}
  const referenceById: Record<string, string> = {}
  for (const row of (bookingRows ?? []) as BookingRow[]) {
    bookings[row.reference] = {
      id: row.id,
      customerId: row.customer_id,
      workerId: row.worker_id,
      customerName: row.customer_name,
      workerName: row.worker_name,
    }
    referenceById[row.id] = row.reference
  }

  const messages = ((rows ?? []) as MessageRow[]).map((row) => {
    const bookingRef = row.booking_id ? referenceById[row.booking_id] ?? null : null
    const booking = bookingRef ? bookings[bookingRef] : null
    const outgoing = row.sender_id === userId
    const author = row.sender_id === booking?.customerId
      ? booking.customerName
      : row.sender_id === booking?.workerId
        ? booking.workerName
        : outgoing
          ? "You"
          : "Carava user"
    return {
      id: row.id,
      bookingRef,
      author,
      authorId: row.sender_id,
      body: row.body,
      subject: row.subject,
      sentAt: row.created_at,
      read: row.read,
      outgoing,
    } satisfies LiveMessage
  })

  return { messages, bookings }
}

async function resolveBooking(client: SupabaseClient, bookingRef: string, cached?: LiveBooking): Promise<LiveBooking> {
  if (cached) return cached
  const { data, error } = await client
    .from("bookings")
    .select("id, reference, customer_id, worker_id, customer_name, worker_name")
    .eq("reference", bookingRef)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new Error("Booking not found.")
  return { id: data.id, customerId: data.customer_id, workerId: data.worker_id, customerName: data.customer_name, workerName: data.worker_name }
}

/** Messages involving the signed-in user (RLS scoped), grouped by booking. */
export function useSupabaseMessages(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<MessagesData>(enabled && userId ? ["carava-messages", userId] : null, fetchMessages)

  useEffect(() => {
    const client = getSupabaseBrowserClient()
    if (!enabled || !userId || !client) return
    const channel = client
      .channel(`carava-messages-${userId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, () => { void mutate() })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [enabled, mutate, userId])

  const sendBookingMessage = useCallback(
    async (bookingRef: string, body: string) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to send a message.")
      const booking = await resolveBooking(client, bookingRef, data?.bookings[bookingRef])
      const recipient = booking.customerId === userId ? booking.workerId : booking.customerId
      if (!recipient) throw new Error("This booking has no other participant yet.")

      const { error } = await client.from("messages").insert({
        sender_id: userId,
        recipient_id: recipient,
        booking_id: booking.id,
        subject: `Booking ${bookingRef}`,
        body,
      })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [data?.bookings, mutate, userId],
  )

  const markBookingRead = useCallback(
    async (bookingRef: string) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) return
      const booking = await resolveBooking(client, bookingRef, data?.bookings[bookingRef])
      const { error } = await client
        .from("messages")
        .update({ read: true })
        .eq("booking_id", booking.id)
        .eq("recipient_id", userId)
        .eq("read", false)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [data?.bookings, mutate, userId],
  )

  return {
    messages: data?.messages ?? null,
    bookings: data?.bookings ?? {},
    sendBookingMessage,
    markBookingRead,
    reload: mutate,
  }
}
