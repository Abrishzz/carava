import { readdir, readFile } from "node:fs/promises"
import path from "node:path"
import pg from "pg"

process.loadEnvFile(".env.local")

const connectionString = process.env.SUPABASE_DB_URL
if (!connectionString) {
  console.error("SUPABASE_DB_URL is not set in .env.local")
  process.exit(1)
}

const migrationsDir = path.join(process.cwd(), "supabase", "migrations")
const files = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql")).sort()

const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } })

try {
  await client.connect()
  await client.query(`
    create table if not exists public.schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `)
  const applied = new Set((await client.query("select name from public.schema_migrations")).rows.map((row) => row.name))

  let count = 0
  for (const file of files) {
    if (applied.has(file)) {
      console.log(`skip  ${file}`)
      continue
    }
    const sql = await readFile(path.join(migrationsDir, file), "utf8")
    console.log(`apply ${file}`)
    try {
      await client.query("begin")
      await client.query(sql)
      await client.query("insert into public.schema_migrations (name) values ($1)", [file])
      await client.query("commit")
      count += 1
    } catch (error) {
      await client.query("rollback")
      console.error(`\n${file} failed: ${error.message}`)
      if (error.position) console.error(`position ${error.position}`)
      process.exitCode = 1
      break
    }
  }
  console.log(count ? `\nApplied ${count} migration(s).` : "\nDatabase is up to date.")
} finally {
  await client.end().catch(() => {})
}
