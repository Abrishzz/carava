// Development seed: gives the six demo marketplace workers real Supabase
// accounts so bookings and dashboards can run against the live backend.
// DEV ONLY - the accounts use a shared known password. Delete them before a
// public launch.
import { createClient } from "@supabase/supabase-js"
import pg from "pg"

process.loadEnvFile(".env.local")

const DEV_PASSWORD = "CaravaDemo123!"
const workers = [
  { legacyId: "abebe-tadesse", phone: "+251911100001", name: "Abebe Tadesse", headline: "Certified electrician · 8 years experience", category: "Electricians", location: "Bole, Adama", rate: 450, experience: 8, verified: true, available: true, languages: ["Amharic", "Afaan Oromo"], skills: ["Residential wiring", "Solar installation", "Safety inspection"], about: "I help Adama families feel safe and comfortable with careful electrical work, clear communication, and reliable follow-through.", initials: "AT", rating: 4.9, reviews: 42, joinedAt: "2026-01-12" },
  { legacyId: "sara-mekonnen", phone: "+251911100002", name: "Sara Mekonnen", headline: "Home chef & event catering", category: "Cooks", location: "Mebrat Hayl, Adama", rate: 380, experience: 6, verified: true, available: true, languages: ["Amharic", "English"], skills: ["Ethiopian cuisine", "Meal prep", "Event catering"], about: "Thoughtful, delicious food for family gatherings, celebrations, and everyday meals.", initials: "SM", rating: 5.0, reviews: 28, joinedAt: "2026-03-04" },
  { legacyId: "dawit-bekele", phone: "+251911100003", name: "Dawit Bekele", headline: "Master carpenter & furniture maker", category: "Carpenters", location: "Kebele 09, Adama", rate: 520, experience: 11, verified: true, available: false, languages: ["Amharic", "Afaan Oromo"], skills: ["Custom furniture", "Cabinetry", "Wood repair"], about: "Handcrafted furniture and thoughtful repairs, made to last with locally sourced materials.", initials: "DB", rating: 4.8, reviews: 35, joinedAt: "2025-11-18" },
  { legacyId: "lemlem-hailu", phone: "+251911100004", name: "Lemlem Hailu", headline: "Professional home cleaner", category: "Cleaners", location: "Ganda, Adama", rate: 300, experience: 5, verified: true, available: true, languages: ["Amharic", "Afaan Oromo"], skills: ["Deep cleaning", "Move-in cleaning", "Laundry"], about: "A dependable and detail-oriented home care professional, ready to make your space feel fresh again.", initials: "LH", rating: 4.9, reviews: 51, joinedAt: "2026-05-21" },
  { legacyId: "mohammed-ali", phone: "+251911100005", name: "Mohammed Ali", headline: "Licensed driver · Safe & punctual", category: "Drivers", location: "Shoa Ber, Adama", rate: 500, experience: 7, verified: true, available: true, languages: ["Afaan Oromo", "Amharic"], skills: ["City driving", "Airport transfer", "Delivery"], about: "Safe, punctual city rides with a friendly local driver who knows Adama inside and out.", initials: "MA", rating: 4.7, reviews: 19, joinedAt: "2025-12-09" },
  { legacyId: "hanna-girma", phone: "+251911100006", name: "Hanna Girma", headline: "Patient mathematics tutor", category: "Tutors", location: "Kebele 04, Adama", rate: 350, experience: 4, verified: false, available: true, languages: ["Amharic", "English"], skills: ["Mathematics", "Exam preparation", "Grades 6–12"], about: "Making mathematics feel approachable with patient one-to-one lessons and a plan for every learner.", initials: "HG", rating: 5.0, reviews: 16, joinedAt: "2026-06-02" },
]

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } })
await db.connect()

try {
  for (const worker of workers) {
    const existing = await db.query("select id from public.profiles where phone = $1", [worker.phone])
    let id = existing.rows[0]?.id
    if (!id) {
      const { data, error } = await admin.auth.admin.createUser({
        email: `p${worker.phone.replace(/\D/g, "")}@example.com`,
        password: DEV_PASSWORD,
        email_confirm: true,
        user_metadata: { phone: worker.phone, account_type: "worker", full_name: worker.name },
      })
      if (error) throw new Error(`${worker.name}: ${error.message}`)
      id = data.user.id
    }

    await db.query("update public.profiles set full_name = $2, role = 'worker' where id = $1", [id, worker.name])
    await db.query(
      `insert into public.workers (id, display_name, headline, category, location, hourly_rate_minor, experience_years, verified, available, languages, skills, about, initials, rating, review_count, joined_at, legacy_demo_id)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
       on conflict (id) do update set
         display_name = excluded.display_name, headline = excluded.headline, category = excluded.category,
         location = excluded.location, hourly_rate_minor = excluded.hourly_rate_minor,
         experience_years = excluded.experience_years, verified = excluded.verified, available = excluded.available,
         languages = excluded.languages, skills = excluded.skills, about = excluded.about,
         initials = excluded.initials, rating = excluded.rating, review_count = excluded.review_count,
         joined_at = excluded.joined_at, legacy_demo_id = excluded.legacy_demo_id`,
      [id, worker.name, worker.headline, worker.category, worker.location, worker.rate * 100, worker.experience,
       worker.verified, worker.available, worker.languages, worker.skills, worker.about, worker.initials,
       worker.rating, worker.reviews, worker.joinedAt, worker.legacyId],
    )
    console.log(`seeded ${worker.name} (${worker.legacyId}) as ${id}`)
  }

  const jobs = [
    { legacyId: "job-1", title: "Experienced Electrician for new café", company: "Kora Coffee House", category: "Electricians", location: "Bole, Adama", type: "Project contract", salary: "ETB 8,000–12,000", description: "Looking for a licensed electrician to complete lighting and outlet installation for our new café space. Materials provided.", applicants: 8, verified: true, moderation: "approved", hoursAgo: 2 },
    { legacyId: "job-2", title: "Part-time weekend home cook", company: "Private household", category: "Cooks", location: "Mebrat Hayl, Adama", type: "Part-time", salary: "ETB 3,500 / month", description: "Prepare lunch and dinner for a family of four each Saturday and Sunday. Ethiopian cuisine preferred.", applicants: 12, verified: false, moderation: "approved", hoursAgo: 5 },
    { legacyId: "job-3", title: "Delivery rider — afternoon shift", company: "Guzo Express", category: "Delivery workers", location: "Adama city center", type: "Full-time", salary: "ETB 6,000–9,000 / month", description: "Join a growing local delivery team. Valid motorcycle license required; company motorbike available.", applicants: 23, verified: true, moderation: "approved", hoursAgo: 24 },
    { legacyId: "job-4", title: "Furniture carpenter for growing workshop", company: "Mekdes Interiors", category: "Carpenters", location: "Kebele 09, Adama", type: "Full-time", salary: "ETB 10,000–14,000 / month", description: "We are adding an experienced carpenter to our small furniture team. Strong finishing skills are a plus.", applicants: 6, verified: true, moderation: "approved", hoursAgo: 30 },
    { legacyId: "job-5", title: "Office cleaner, weekday mornings", company: "Horizon Accounting", category: "Cleaners", location: "Shoa Ber, Adama", type: "Recurring", salary: "ETB 450 / day", description: "Keep a small office tidy each weekday morning. Two to three hours per day; supplies provided.", applicants: 14, verified: false, moderation: "approved", hoursAgo: 48 },
    { legacyId: "job-6", title: "Construction helpers needed this week", company: "Abdi Construction", category: "Construction workers", location: "Dabe, Adama", type: "Daily", salary: "ETB 650 / day", description: "Seeking three dependable helpers for a residential renovation. Lunch and transport allowance included.", applicants: 31, verified: true, moderation: "approved", hoursAgo: 72 },
    { legacyId: "job-7", title: "Weekend event service team", company: "Kora Coffee House", category: "Waiters", location: "Bole, Adama", type: "Temporary", salary: "ETB 700 / day", description: "Join the café team for weekend events. Hospitality experience and friendly service are valued.", applicants: 0, verified: false, moderation: "pending", hoursAgo: 0 },
  ]

  for (const job of jobs) {
    await db.query(
      `insert into public.jobs (legacy_demo_id, title, company, category, location, employment_type, salary_text, description, moderation_status, applicants_count, verified, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       on conflict (legacy_demo_id) do update set
         title = excluded.title, company = excluded.company, category = excluded.category,
         location = excluded.location, employment_type = excluded.employment_type,
         salary_text = excluded.salary_text, description = excluded.description,
         moderation_status = excluded.moderation_status, verified = excluded.verified`,
      [job.legacyId, job.title, job.company, job.category, job.location, job.type, job.salary, job.description, job.moderation, job.applicants, job.verified, new Date(Date.now() - job.hoursAgo * 3600_000).toISOString()],
    )
  }
  console.log(`seeded ${jobs.length} marketplace jobs`)

  const services = [
    { legacyId: "svc-1", provider: "abebe-tadesse", title: "Home electrical repair & safety check", category: "Electricians", price: 450, unit: "hour", rating: 4.9, location: "Bole, Adama" },
    { legacyId: "svc-2", provider: "sara-mekonnen", title: "Fresh home-cooked meals for your week", category: "Cooks", price: 1200, unit: "visit", rating: 5.0, location: "Mebrat Hayl, Adama" },
    { legacyId: "svc-3", provider: "lemlem-hailu", title: "A full home refresh, room by room", category: "Cleaners", price: 600, unit: "visit", rating: 4.9, location: "Ganda, Adama" },
  ]

  for (const service of services) {
    const provider = (await db.query("select id from public.workers where legacy_demo_id = $1", [service.provider])).rows[0]
    if (!provider) continue
    await db.query(
      `insert into public.services (legacy_demo_id, provider_id, title, category, price_minor, unit, rating, location)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       on conflict (legacy_demo_id) do update set
         provider_id = excluded.provider_id, title = excluded.title, category = excluded.category,
         price_minor = excluded.price_minor, unit = excluded.unit, rating = excluded.rating, location = excluded.location`,
      [service.legacyId, provider.id, service.title, service.category, service.price * 100, service.unit, service.rating, service.location],
    )
  }
  console.log(`seeded ${services.length} marketplace services`)

  // Development admin account (role is set with the service connection
  // because signup metadata can never grant admin).
  const adminPhone = "+251911100000"
  const existingAdmin = (await db.query("select id from public.profiles where phone = $1", [adminPhone])).rows[0]
  let adminId = existingAdmin?.id
  if (!adminId) {
    const { data, error } = await admin.auth.admin.createUser({
      email: `p${adminPhone.replace(/\D/g, "")}@example.com`,
      password: DEV_PASSWORD,
      email_confirm: true,
      user_metadata: { phone: adminPhone, account_type: "customer", full_name: "Carava Admin" },
    })
    if (error) throw new Error(`admin: ${error.message}`)
    adminId = data.user.id
  }
  await db.query("update public.profiles set full_name = 'Carava Admin', role = 'admin' where id = $1", [adminId])
  console.log(`seeded admin ${adminPhone} as ${adminId}`)

  console.log(`\nDone. Dev password for seeded workers: ${DEV_PASSWORD}`)
} finally {
  await db.end()
}
