"use client"

import { useCallback } from "react"
import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type LiveReview = {
  id: string
  bookingRef: string
  serviceTitle: string
  authorId: string
  workerId: string
  author: string
  rating: number
  body: string
  status: string
  reply: string | null
  createdAt: string
}

type ReviewRow = {
  id: string
  booking_id: string | null
  author_id: string
  worker_id: string
  rating: number
  body: string
  status: string
  reply: string | null
  created_at: string
  booking: { reference: string; service_title: string; customer_name: string; worker_name: string } | null
}

async function fetchReviews([, userId]: [string, string]): Promise<LiveReview[]> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const { data, error } = await client
    .from("reviews")
    .select("id, booking_id, author_id, worker_id, rating, body, status, reply, created_at, booking:bookings(reference, service_title, customer_name, worker_name)")
    .order("created_at", { ascending: false })
  if (error) throw new Error(error.message)

  return ((data ?? []) as unknown as ReviewRow[]).map((row) => ({
    id: row.id,
    bookingRef: row.booking?.reference ?? "",
    serviceTitle: row.booking?.service_title ?? "",
    authorId: row.author_id,
    workerId: row.worker_id,
    author: row.author_id === userId ? "You" : row.booking?.customer_name || "Customer",
    rating: row.rating,
    body: row.body,
    status: row.status,
    reply: row.reply,
    createdAt: row.created_at,
  }))
}

export function useSupabaseReviews(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<LiveReview[]>(enabled && userId ? ["carava-reviews", userId] : null, fetchReviews, {
    revalidateOnFocus: false,
  })

  const submitReview = useCallback(
    async (input: { bookingRef: string; rating: number; body: string }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to leave a review.")
      const { data: booking, error: bookingError } = await client
        .from("bookings")
        .select("id, worker_id")
        .eq("reference", input.bookingRef)
        .maybeSingle()
      if (bookingError) throw new Error(bookingError.message)
      if (!booking) throw new Error("Booking not found.")
      if (!booking.worker_id) throw new Error("This booking has no professional assigned.")

      const { error } = await client.from("reviews").insert({
        booking_id: booking.id,
        author_id: userId,
        worker_id: booking.worker_id,
        rating: input.rating,
        body: input.body,
      })
      if (error) throw new Error(/duplicate|unique/i.test(error.message) ? "You already reviewed this booking." : error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const replyToReview = useCallback(
    async (reviewId: string, reply: string) => {
      const client = getSupabaseBrowserClient()
      if (!client) throw new Error("Supabase is not configured.")
      const { error } = await client.rpc("reply_to_review", { p_review_id: reviewId, p_reply: reply })
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate],
  )

  return { reviews: data ?? null, submitReview, replyToReview, reload: mutate }
}
