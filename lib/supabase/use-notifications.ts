"use client"

import { useCallback, useEffect } from "react"
import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type LiveNotification = {
  id: string
  title: string
  body: string
  kind: string
  read: boolean
  createdAt: string
}

type NotificationRow = {
  id: string
  title: string
  body: string
  kind: string
  read: boolean
  created_at: string
}

async function fetchNotifications([, userId]: [string, string]): Promise<LiveNotification[]> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")
  const { data, error } = await client
    .from("notifications")
    .select("id, title, body, kind, read, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(100)
  if (error) throw new Error(error.message)
  return ((data ?? []) as NotificationRow[]).map((row) => ({
    id: row.id,
    title: row.title,
    body: row.body,
    kind: row.kind,
    read: row.read,
    createdAt: row.created_at,
  }))
}

export function useSupabaseNotifications(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<LiveNotification[]>(enabled && userId ? ["carava-notifications", userId] : null, fetchNotifications, {
    revalidateOnFocus: false,
  })

  useEffect(() => {
    const client = getSupabaseBrowserClient()
    if (!enabled || !userId || !client) return
    const channel = client
      .channel(`carava-notifications-${userId}-${crypto.randomUUID()}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications" }, () => { void mutate() })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [enabled, mutate, userId])

  const markRead = useCallback(
    async (id: string) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to update notifications.")
      const { error } = await client.from("notifications").update({ read: true }).eq("id", id).eq("user_id", userId)
      if (error) throw new Error(error.message)
      await mutate()
    },
    [mutate, userId],
  )

  const markAllRead = useCallback(async () => {
    const client = getSupabaseBrowserClient()
    if (!client || !userId) throw new Error("Sign in to update notifications.")
    const { error } = await client.from("notifications").update({ read: true }).eq("user_id", userId).eq("read", false)
    if (error) throw new Error(error.message)
    await mutate()
  }, [mutate, userId])

  return { notifications: data ?? null, markRead, markAllRead, reload: mutate }
}
