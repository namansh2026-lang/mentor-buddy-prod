# Mentor Buddy — Engineering Architecture & Scale Roadmap (0 -> 1,00,000+ Students)

## 1. System Architecture (₹0 Commercial-Ready Free Tier)

| Layer | Service | Free Tier Capacity | Why Chosen |
| --- | --- | --- | --- |
| **Frontend & CDN** | Cloudflare Pages | Unlimited bandwidth, 500 builds/mo, Global Edge SSL | Commercial use allowed (unlike Vercel Hobby), handles sudden Reel/YouTube viral traffic spikes at ₹0 |
| **Database, Auth & API** | Supabase (PostgreSQL 15) | 50,000 MAU, 500 MB DB, 1 GB Storage, 5 GB Egress | Built-in Row Level Security (RLS), Email OTP Auth, RPC server functions, Realtime |
| **Anti-Bot Firewall** | Cloudflare Turnstile | Unlimited free CAPTCHA challenges | Blocks fake signup bots & OTP spam natively inside Supabase Auth |
| **Source Control & CI/CD** | GitHub (Private Repo) | Unlimited private repos | Auto-deploys to Cloudflare Pages on every `git push` |
| **Mobile App Experience** | Progressive Web App (PWA) | ₹0 | Students tap "Add to Home Screen" on Android Chrome for native app feel |

---

## 2. Database Schema Overview (17 Production Tables)

1. `profiles` — User identity, strictly protected `role` & `tier` (guarded by `trg_prevent_profile_escalation`).
2. `platform_settings` — Single-row (`id = 1`) live pricing, UPI ID, payee name, and WhatsApp number.
3. `site_banners` — Live clickable dashboard offer banners controlled exclusively by Super Admin.
4. `mentors` — Public mentor directory (AIIMS/MAMC/JIPMER ranks, call price, call note, photo, active toggle).
5. `mentor_interests` — Student "Interested?" leads routed strictly to matching Mentor + Super Admin.
6. `paid_tests` — Full CBT mock tests (`questions` JSONB hidden from direct student SELECT).
7. `cbt_attempts` — Server-timed exam sessions graded inside PostgreSQL (`submit_cbt_attempt`).
8. `paid_notes` — High-yield NCERT & Pro chapter notes (RLS-protected; catalog metadata exposed safely).
9. `paid_qbank` — Chapterwise practice MCQ bank (RLS-protected).
10. `polls` — Daily NEET sprint polls published by Mentors / Moderators / Super Admin.
11. `poll_attempts` — Timed student poll submissions (`+4/-1`, `time_taken_ms`, 1 attempt per poll) powering the Live Leaderboard.
12. `daily_study_logs` — Per-date academic tracker (Bio/Chem/Phy solved counts, accuracy, study seconds, daily notes) powering Date Jump Calendar.
13. `announcements` — Role-targeted live notifications with pin-to-top support.
14. `promo_codes` — Mentor referral codes (`15% student off`, `35% mentor commission`, expiry date, active toggle).
15. `payment_requests` — UPI orders with `UNIQUE` 12-digit UTR check (zero replay attacks).
16. `student_access` — Fine-grained per-student course/test/note entitlements.
17. `mentor_commissions` + `audit_logs` — Automated 35% affiliate payout ledger & immutable Super Admin security log.

---

## 3. Scaling Playbook (Zero-to-1 Lakh+ NEET Aspirants)

### Stage 1: Launch (0 – 10,000 Students) — ₹0/month
- Run on Cloudflare Pages Free + Supabase Free + Manual UPI QR (0% payment gateway fee).
- Activate **MBBS Affiliate Engine**: Onboard 20–50 MBBS students from AIIMS/MAMC/State GMCs with `?ref=CODE` links (15% off for students, 35% payout per sale — zero fixed salary cost).
- Run a **Sunday Free All-India NCERT Mini-CBT** every week to build students' Mistake Notebook & Study Calendar habit, then upsell ₹9 notes / ₹19 single CBT / ₹299 full test series.

### Stage 2: Growth (10,000 – 1,00,000 Students) — ~₹2,100/month
- Upgrade ONLY Supabase to **Pro ($25/mo)**: 100K MAU, 8 GB DB, 250 GB egress, daily automated backups. (Covered by just ~8 Test Series sales/month!)
- Move mentor photos & PDF notes from base64 text to **Cloudflare R2** (10 GB free, ₹0 egress).
- Add **Razorpay / Cashfree UPI Checkout + Supabase Edge Function webhook** so payments auto-unlock in 2 seconds without manual UTR approval.

### Stage 3: Hyper-Scale (1,00,000+ Students)
- Dedicated Postgres Compute + Read Replica for Sunday mock test spikes.
- Package PWA as an Android **TWA (Trusted Web Activity)** on Google Play Store (one-time $25 Play Console fee).
