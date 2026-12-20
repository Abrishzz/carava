# Carava × Supabase

The backend runs on the hosted Supabase project configured in `.env.local`:

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL (safe for the browser) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable key (safe for the browser, RLS enforced) |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key. Server-only: registration, admin, payments |
| `SUPABASE_DB_URL` | Postgres connection for migrations. Use the **pooler** host |

Never put the secret key in a `NEXT_PUBLIC_*` variable or import `lib/supabase/server.ts` from a client component.

## Migrations

```bash
pnpm supabase:migrate     # apply supabase/migrations/*.sql in order
```

Applied migrations are tracked in `public.schema_migrations`. Files are applied once, in a transaction.

`supabase/migrations/0001_initial_schema.sql` creates the core domain tables, enums, triggers, and RLS policies:

- Identity: `profiles` (phone, role, status) + public `workers` / `businesses` marketplace rows
- Marketplace: `categories`, `services`, `worker_portfolio`, `worker_credentials`, `verification_requests`
- Work: `jobs`, `applications`, `invitations`
- Bookings: `bookings`, `booking_events` + the `transition_booking()` state machine
- Communication: `messages`, `notifications`
- Trust & money: `reviews`, `disputes`, `payments` (mock ledger), `audit_logs`
- Admin: `platform_settings`, `saved_workers`

`0002_storage.sql` creates the `carava-avatars`, `carava-portfolio`, `carava-certificates`, and `carava-verification` buckets with owner-folder policies. `0003_seed_reference_data.sql` seeds the six marketplace categories, their subcategories, and platform settings.

## Phone registration without OTP

Supabase's free plan has no SMS provider, and phone sign-up is disabled on the project. Carava therefore uses phone + password with an internal deterministic email:

- The user enters only a phone number and password.
- `POST /api/auth/register` (server, secret key) calls `auth.admin.createUser` with `email_confirm: true`, so **no email or SMS is ever sent**.
- The real phone is stored in `user_metadata.phone` and mirrored into `public.profiles.phone` by the `on_auth_user_created` trigger.
- Sign-in uses `signInWithPassword` with the same derived email.

If you later add an SMS provider, switch `lib/supabase/auth.ts` to `signUp({ phone, password })` and remove the internal email mapping.

## Roles and security

- `profiles.role` is one of `customer`, `worker`, `business`, `admin`.
- Signup metadata can only create customer/worker/business profiles; `admin` is never accepted from metadata.
- Users cannot change their own role, status, or phone (`protect_profile_fields`).
- RLS is enabled on every Carava table. Public marketplace tables allow anonymous reads; private tables are scoped to the owning user, booking participants, or admins.
- `transition_booking()` is the only way customers/workers change booking status; it checks the actor's role, the state machine, and writes an event, a notification, and an audit row.
- A business cannot approve its own jobs (`protect_job_moderation`).

## Development seed

```bash
pnpm supabase:seed
```

Creates real Supabase accounts for the six demo marketplace workers (`+251911100001` … `+251911100006`, dev password `CaravaDemo123!`, **development only**) and links them to the demo slugs through `workers.legacy_demo_id`. This lets the booking flow run against the live backend while the marketplace UI still uses the demo catalog. Delete these accounts before a public launch.

## Current integration state

Supabase backs:

- **Authentication**: phone + password registration, sign-in, sign-out, session persistence, and workspace guards.
- **Profiles**: onboarding writes `profiles` plus the matching `workers`/`businesses` row.
- **Bookings**: the customer booking dialog inserts real booking rows; status changes go through `transition_booking`; customers, workers, and admins see RLS-scoped records with live notifications.
- **Saved workers**: favourites persist per customer in `saved_workers`.
- **Jobs and applications**: public jobs read from `jobs`; workers apply through `applications`; the worker dashboard shows live application records (RLS scoped).
- **Profile editors**: the customer profile form and the worker profile / skills / pricing form read and write `profiles` and `workers` (headline, about, category, skills, hourly rate, availability days).
- **Marketplace catalog**: home, search, categories, worker detail lookup, and service detail read workers, services, and categories from Supabase (anonymous reads, RLS-scoped). New worker signups appear in search immediately.
- **Messaging**: booking conversations and the dashboard inbox read/write `messages` (booking-scoped, RLS limited to the booking's customer and worker); unread messages are marked read when a conversation opens. Supabase Realtime pushes new messages and notifications to open clients.
- **Dashboard data**: the dashboard resolves workers from the live catalog, so saved and applied-to workers created after launch render correctly.
- **Notifications**: the notifications page reads `notifications`, marks one/all read in Supabase, and refreshes over Realtime.
- **Support and reports**: contact messages and profile reports are stored in `support_requests` and `profile_reports` (public insert, admin-only read/update via RLS).
- **Worker portfolio & certificates**: the worker dashboard uploads real files to `carava-portfolio` (public) and `carava-certificates` (private, signed URLs) and records them in `worker_portfolio` / `worker_credentials`. Public worker profiles read portfolio items and credentials back from Supabase.
- **Settings & privacy**: the account Settings and Privacy & data pages persist switches in `profiles.preferences`, and language changes are stored in `profiles.locale`.
- **Mock payments**: completing a booking creates one pending `payments` ledger row (trigger, unique per booking); the account Payments/Receipts and worker Earnings/Payouts pages read those records. No real money moves.
- **Reviews**: customers review completed bookings (`reviews`), the worker rating recalculates by trigger, and workers reply through the `reply_to_review()` RPC.
- **Admin workspace**: `/admin` is enabled for admins with Supabase-backed Users (suspend/activate), Job approval, Worker verification, Messages & support (contact messages and profile reports), Payments (mock ledger), Disputes, Platform settings, and Audit logs. Mutations go through the `admin_*` RPCs, which check the admin role and write audit + notification rows.
- **Business workspace**: `/business` is enabled for business accounts with Supabase-backed Company profile, Company verification (request → admin queue), Vacancies (post/edit jobs pending review), the applicant pipeline (Applicants, Candidates, Recruitment pipeline, Interviews) with stage updates on real `applications`, team roles/members, worker assignments (visible to the assigned worker), and computed Analytics. Role-based routing sends each account to its own workspace.
- **Admin notifications**: the admin workspace includes the shared Supabase notification inbox.

The remaining marketplace and dashboard catalog data (jobs, applications, saved workers, messages, admin records) still defaults to the browser-local demo adapter. Migrating each slice is the next phase (see `CARAVA_PRODUCTION_DEVELOPMENT_PLAN.md`).

## Free-plan notes

- Projects pause after about a week without activity.
- 500 MB database, 1 GB storage, 50k monthly active users, 2 projects.
- No backups or SLA. Add a scheduled `pg_dump` before relying on it for real customer data.
