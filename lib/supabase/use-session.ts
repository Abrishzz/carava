"use client"

import { useEffect, useState } from "react"
import type { User } from "@supabase/supabase-js"
import { getSupabaseBrowserClient, isSupabaseConfigured } from "./client"

export type CaravaProfile = {
  id: string
  phone: string | null
  full_name: string
  role: "customer" | "worker" | "business" | "admin"
  status: "active" | "pending" | "suspended"
}

export const PROFILE_UPDATED_EVENT = "carava:profile-updated"

export function notifyProfileUpdated() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT))
}

/**
 * Live Supabase session + profile. Falls back to a no-op when the app runs in
 * browser-local demo mode (no Supabase env vars).
 */
export function useSupabaseSession() {
  const configured = isSupabaseConfigured()
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<CaravaProfile | null>(null)
  const [loading, setLoading] = useState(configured)

  useEffect(() => {
    const client = getSupabaseBrowserClient()
    if (!client) return
    let active = true

    const loadProfile = async (nextUser: User | null) => {
      if (!nextUser) {
        if (active) setProfile(null)
        return
      }
      const { data } = await client
        .from("profiles")
        .select("id, phone, full_name, role, status")
        .eq("id", nextUser.id)
        .maybeSingle()
      if (active) setProfile((data as CaravaProfile | null) ?? null)
    }

    client.auth.getSession().then(({ data }) => {
      if (!active) return
      setUser(data.session?.user ?? null)
      setLoading(false)
      void loadProfile(data.session?.user ?? null)
    })

    const { data: subscription } = client.auth.onAuthStateChange((_event, session) => {
      if (!active) return
      setUser(session?.user ?? null)
      setLoading(false)
      void loadProfile(session?.user ?? null)
    })

    const onProfileUpdated = () => {
      client.auth.getSession().then(({ data }) => {
        if (active) void loadProfile(data.session?.user ?? null)
      })
    }
    window.addEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated)

    return () => {
      active = false
      subscription.subscription.unsubscribe()
      window.removeEventListener(PROFILE_UPDATED_EVENT, onProfileUpdated)
    }
  }, [])

  return { configured, loading, profile, user }
}
