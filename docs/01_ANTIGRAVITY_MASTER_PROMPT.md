# ANTIGRAVITY MASTER ENGINEERING PROMPT — MENTOR BUDDY (PRODUCTION v2)

> **HOW TO USE THIS FILE:**
> Open this folder (`mentor-buddy-pro`) inside **Antigravity IDE** (or Claude Code / Zed AI).
> Copy everything below `--- PROMPT START ---` and paste it as your FIRST prompt.
> Because `prototype/`, `assets/`, `supabase/01_FULL_PRODUCTION_SCHEMA.sql`, and `03_SECURITY_AUDIT_CHECKLIST.md` are already inside this workspace, Antigravity will inspect them and engineer a clean, modular, zero-error production build.

--- PROMPT START ---

Act as a **Principal Full-Stack Engineer & Application Security Architect (IIT CSE / Staff Engineer standard)**.
We are building **Mentor Buddy — NEET UG 2027/28 Precision CBT & 1-on-1 Mentorship Platform** from scratch into a clean, modular, battle-tested, security-hardened production web application ready for **100,000+ Indian NEET students** on a **₹0 initial hosting stack** (Cloudflare Pages + Supabase Free + Cloudflare Turnstile).

### 1. WORKSPACE REFERENCES (READ THESE FIRST BEFORE WRITING CODE)
Inspect all existing files in this workspace before creating your plan:
1. `prototype/` — Complete working UI prototype showing all desired flows, dark/light precision aesthetic (`#070B14`, `#0B1220`, `#0088FF`, `#00D4FF`), and business logic.
2. `supabase/01_FULL_PRODUCTION_SCHEMA.sql` — Our exact hardened PostgreSQL schema, RLS policies, anti-escalation triggers, and server-side RPCs. Match all table/column/RPC names 1:1 with this SQL.
3. `assets/mentorbuddy-logo-512.jpeg`, `assets/mentorbuddy-logo-192.png`, and `assets/mentorbuddy-upi-qr.png` — Official brand logo and branded UPI QR asset. Copy them to `public/` and wire them into Sidebar, Login modal, Favicon, PWA manifest, OpenGraph WhatsApp preview, and UPI Checkout fallback.
4. `03_SECURITY_AUDIT_CHECKLIST.md` — Non-negotiable security controls. Every single vulnerability listed must remain closed.

### 2. CORE ARCHITECTURE & MODULAR FOLDER STRUCTURE
Do NOT leave everything inside one monolithic 5,000-line file. Refactor cleanly into a **Vite + React 19 + TypeScript + Tailwind CSS v4** production architecture with **route/tab-level `React.lazy()` code splitting** so Tier-2/3 city students on 4G load the Dashboard in under 1 second:

```text
src/
├── lib/
│   ├── supabase.ts          # Single typed Supabase client reading strictly from import.meta.env
│   ├── constants.ts         # NEET 2027/28 dates, subject colors, fallback demo data
│   └── utils.ts             # Safe storage, clipboard copy, date helpers, image compression
├── context/
│   ├── AuthContext.tsx      # Session, profile, strict owner lock, role preview switcher
│   └── ToastContext.tsx     # Global accessible toast notifications
├── components/
│   ├── layout/              # Sidebar, MobileDrawer, TopHeader, NotificationBell, BrandLogo
│   └── ui/                  # ErrorBoundary, TurnstileWidget, Skeleton loaders, ConfirmModal
├── features/
│   ├── auth/                # AuthModal (Email+Pass + 6-digit Email OTP + Honeypot + Turnstile)
│   ├── banners/             # BannerStrip (Dashboard) + BannerManager (Super Admin only)
│   ├── dashboard/           # NEET 2027/28 Countdowns, Telemetry KPIs, SVG Score Graph, Topper Benchmarks
│   ├── polls/               # DailyPollArena (Live stopwatch + +4/-1 + Timed Leaderboard + Topper vs You)
│   ├── calendar/            # AcademicCalendar (Monthly heatmap + Date Jump + Subject breakdown + DB sync)
│   ├── cbt/                 # CbtCatalog + CbtExamEngine (Server-gated RPC start/submit, zero answer-key leak)
│   ├── qbank/               # Chapterwise Q-Bank + PYQs Archive + Mistake Notebook
│   ├── notes/               # NCERT & Pro Notes (RLS-gated + subtle anti-leak user email watermark)
│   ├── omr/                 # Daily Study Check-in & OMR Tracker
│   ├── mentors/             # 1-on-1 Mentors Showcase, Call Booking, "Interested?" Lead Modal
│   ├── purchases/           # Pricing & Bundles, UPI Checkout (Dynamic QR + Branded QR + 12-digit UTR), My Purchases
│   ├── profile/             # Student Profile editor + Logout
│   ├── mentor-hub/          # Mentor & Moderator workspace (Polls, Announcements, Self Photo, 35% Referral Links, Leads)
│   ├── uploader/            # Uploader Studio (JSON CBT Publisher, Notes Publisher, Q-Bank Bulk JSON Publisher)
│   └── admin/               # Super Admin Panel (Approvals, Broadcasts, Banners, Mentors Studio, Content Manager, Live Settings, Promo & 35% Payouts, Users & Roles, Audit Logs)
├── App.tsx
└── main.tsx
```

### 3. STRICT ROLE-BASED ACCESS CONTROL (RBAC) MATRIX
Enforce in BOTH UI guards AND Supabase RLS (`01_FULL_PRODUCTION_SCHEMA.sql`):
- **Super Admin (`super_admin` AND `lower(email) === VITE_SUPER_ADMIN_EMAIL`)**:
  - Full control over Live Pricing & UPI settings, Live Dashboard Banners & Offers, Mentors Studio (CRUD + photos + call prices), Payment Approvals & Manual Course Grants, Promo Codes & 35% Mentor Commission Payouts, Users & Roles management, Full Content Manager (edit/delete notes, tests, Q-bank, polls, broadcasts), Audit Logs, and a "View As Role" preview switcher.
- **Mentor (`mentor`)**:
  - Can publish/delete Daily Polls, send announcements to Students, update ONLY their own mentor profile photo via `mentor_update_own_photo` RPC, view ONLY their own interested student leads, copy their `?ref=CODE` referral link, and track their 35% commissions.
  - CANNOT access pricing, banners, other mentors, user roles, or payment approvals.
- **Moderator / Content Team (`moderator`, `test_uploader`, `content_editor`)**:
  - Can upload and edit NCERT updates, chapters, Pro Notes, CBT Mock Tests, Q-Bank questions, Daily Polls, and pin announcements.
  - CANNOT access pricing, banners, user roles, or UPI approvals.
- **Student (`student`)**:
  - Can solve Free & Unlocked CBT Tests, Q-Bank, PYQs, Timed Daily Polls (ranked by Marks -> Correct Count -> Fastest Avg Speed), inspect Topper vs You comparison, use the Interactive Study Calendar with Date Jump, track Mistake Notebook, manage Profile, view My Purchases & live UPI UTR status, and book/message 1-on-1 Mentors.

### 4. NON-NEGOTIABLE SECURITY & ANTI-CHEAT RULES
1. **Zero Hardcoded Secrets**: Never hardcode `service_role` keys or private secrets in frontend code. Read `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SUPER_ADMIN_EMAIL`, and `VITE_TURNSTILE_SITE_KEY` strictly from `import.meta.env`.
2. **Zero Answer-Key Leakage**: Paid CBT tests MUST load via `supabase.rpc('start_cbt_attempt')` (which strips `ans` and `exp`) and grade via `supabase.rpc('submit_cbt_attempt')`. Never query raw `paid_tests.questions` from student role.
3. **Zero Privilege Escalation**: Never allow client-side role overrides to bypass Supabase RLS. Rely on the PostgreSQL trigger `prevent_profile_privilege_escalation`.
4. **Anti-Bot & XSS Safety**: Keep hidden honeypot + 1.5s submit throttle + Cloudflare Turnstile hook in `AuthModal`. Never use `dangerouslySetInnerHTML`. Validate all JSON inputs in Uploader Studio before DB insert.
5. **Performance**: Avoid calling full `syncLiveDb()` on every minor realtime event; scope queries with `.limit()` and refresh only the affected table.
6. **Cloudflare Pages Ready**: Keep `public/_headers` (strict CSP, X-Frame-Options DENY, HSTS) and `public/_redirects` (`/* /index.html 200`).

### 5. DESIGN & UX POLISH (CLAUDE-GRADE PRECISION)
- Clean high-contrast **Dark Mode** default (`#070B14` canvas, `#0F172A` elevated cards, `#0088FF` -> `#00D4FF` electric blue gradient accents) + crisp **Light Mode** toggle.
- Smooth responsive layout on mobile (360px Indian budget Android phones) AND desktop (1440px).
- Zero console errors, zero React key warnings, zero unhandled Promise rejections, graceful offline/empty states, and clean loading skeletons.
- Clean Indian defaults: `₹` (INR), IST countdowns for NEET UG 2027 (2 May 2027, 2:00 PM IST) and NEET UG 2028 (7 May 2028, 2:00 PM IST), UPI QR + 12-digit UTR checkout, WhatsApp support deep-link.

### 6. EXECUTION PROTOCOL (FOLLOW STEP BY STEP)
1. First, output a brief **Architecture & Migration Plan** summarizing the exact files you will create.
2. Implement the modular codebase cleanly in `src/` without breaking any feature present in `prototype/`.
3. Run `pnpm install`, `npx tsc --noEmit`, and `pnpm build` to verify **0 TypeScript errors and 0 Vite build errors**.
4. Run a quick security self-check against `03_SECURITY_AUDIT_CHECKLIST.md` and report the exact verification results + any remaining manual Supabase/Cloudflare dashboard steps.

--- PROMPT END ---
