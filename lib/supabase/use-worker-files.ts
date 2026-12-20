"use client"

import { useCallback } from "react"
import useSWR from "swr"
import { getSupabaseBrowserClient } from "./client"

export type WorkerFileRecord = {
  id: string
  title: string
  detail: string
  filePath: string | null
  status: string
  createdAt: string
}

export const ALLOWED_UPLOAD_TYPES = ["application/pdf", "image/jpeg", "image/png"]
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

type FilesData = { portfolio: WorkerFileRecord[]; certificates: WorkerFileRecord[] }

async function fetchFiles([, userId]: [string, string]): Promise<FilesData> {
  const client = getSupabaseBrowserClient()
  if (!client) throw new Error("Supabase is not configured.")

  const [{ data: portfolio, error }, { data: certificates }] = await Promise.all([
    client
      .from("worker_portfolio")
      .select("id, title, category, neighborhood, summary, file_path, created_at")
      .eq("worker_id", userId)
      .order("created_at", { ascending: false }),
    client
      .from("worker_credentials")
      .select("id, name, issuer, year, status, file_path, created_at")
      .eq("worker_id", userId)
      .order("created_at", { ascending: false }),
  ])
  if (error) throw new Error(error.message)

  return {
    portfolio: (portfolio ?? []).map((row) => ({
      id: row.id,
      title: row.title,
      detail: [row.category, row.neighborhood, row.summary].filter(Boolean).join(" · "),
      filePath: row.file_path,
      status: "Published",
      createdAt: row.created_at,
    })),
    certificates: (certificates ?? []).map((row) => ({
      id: row.id,
      title: row.name,
      detail: [row.issuer, row.year].filter(Boolean).join(" · "),
      filePath: row.file_path,
      status: row.status,
      createdAt: row.created_at,
    })),
  }
}

export function useSupabaseWorkerFiles(enabled: boolean, userId: string | undefined) {
  const { data, mutate } = useSWR<FilesData>(enabled && userId ? ["carava-worker-files", userId] : null, fetchFiles, {
    revalidateOnFocus: false,
  })

  const upload = useCallback(
    async (input: { kind: "portfolio" | "certificate"; title: string; detail: string; file: File }) => {
      const client = getSupabaseBrowserClient()
      if (!client || !userId) throw new Error("Sign in to upload files.")
      const bucket = input.kind === "portfolio" ? "carava-portfolio" : "carava-certificates"
      const safeName = input.file.name.replace(/[^a-zA-Z0-9._-]/g, "-")
      const path = `${userId}/${crypto.randomUUID()}-${safeName}`

      const { error: uploadError } = await client.storage.from(bucket).upload(path, input.file, {
        contentType: input.file.type,
        upsert: false,
      })
      if (uploadError) throw new Error(uploadError.message)

      const { error } = input.kind === "portfolio"
        ? await client.from("worker_portfolio").insert({ worker_id: userId, title: input.title, summary: input.detail, file_path: path })
        : await client.from("worker_credentials").insert({ worker_id: userId, name: input.title, issuer: input.detail, year: String(new Date().getFullYear()), file_path: path })
      if (error) {
        await client.storage.from(bucket).remove([path])
        throw new Error(error.message)
      }
      await mutate()
    },
    [mutate, userId],
  )

  const fileUrl = useCallback(async (kind: "portfolio" | "certificate", path: string) => {
    const client = getSupabaseBrowserClient()
    if (!client) throw new Error("Supabase is not configured.")
    if (kind === "portfolio") {
      return client.storage.from("carava-portfolio").getPublicUrl(path).data.publicUrl
    }
    const { data, error } = await client.storage.from("carava-certificates").createSignedUrl(path, 60)
    if (error) throw new Error(error.message)
    return data.signedUrl
  }, [])

  return {
    portfolio: data?.portfolio ?? [],
    certificates: data?.certificates ?? [],
    upload,
    fileUrl,
    reload: mutate,
  }
}
