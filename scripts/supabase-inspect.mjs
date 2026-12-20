import pg from "pg"

process.loadEnvFile(".env.local")
const client = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } })
try {
  await client.connect()
  const types = await client.query("select n.nspname as schema, t.typname as name from pg_type t join pg_namespace n on n.oid = t.typnamespace where t.typtype = 'e' and n.nspname in ('public','auth') order by 1,2")
  console.log("ENUM TYPES:")
  for (const row of types.rows) console.log(` ${row.schema}.${row.name}`)
  const tables = await client.query("select schemaname, tablename, rowsecurity from pg_tables where schemaname in ('public') order by 1,2")
  console.log("\nTABLES:")
  for (const row of tables.rows) console.log(` ${row.schemaname}.${row.tablename} rls=${row.rowsecurity}`)
  const fns = await client.query("select n.nspname as schema, p.proname as name from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' order by 2")
  console.log("\nFUNCTIONS:")
  for (const row of fns.rows) console.log(` ${row.schema}.${row.name}`)
} finally {
  await client.end().catch(() => {})
}
