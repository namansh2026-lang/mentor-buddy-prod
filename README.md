# Mentor Buddy

NEET UG precision CBT and 1-on-1 mentorship platform. React 19, Vite, Tailwind v4, Supabase, Cloudflare Pages and Turnstile.

## Run locally
```bash
cp .env.example .env.local   # add your Supabase URL and anon key
npm install
npm run dev
```

## Database
Run `supabase/01_FULL_PRODUCTION_SCHEMA.sql` once in the Supabase SQL Editor of a fresh project.
The owner email in `VITE_SUPER_ADMIN_EMAIL` becomes `super_admin` automatically on first signup.

## Deploy (Cloudflare Pages)
- Build command: `npm run build`, output directory: `dist`
- Environment variables: the four `VITE_*` values from `.env.example`
- Turnstile: add the site key as `VITE_TURNSTILE_SITE_KEY`, and the secret key in Supabase, Authentication, Attack Protection

## Security
Never put the `service_role` key in the frontend. See `docs/03_SECURITY_AUDIT_CHECKLIST.md`.

## Live setup (already done)
- Supabase project `mentor-buddy-prod` has the full schema applied (18 tables, RLS on every table).
- Cloudflare Turnstile widget and Pages project `mentor-buddy-prod` exist.
- `.env.local` holds the public keys only. The Turnstile secret key goes in Supabase, never in this repo.

## Deploy
```bash
npx wrangler login
npm run deploy
```
