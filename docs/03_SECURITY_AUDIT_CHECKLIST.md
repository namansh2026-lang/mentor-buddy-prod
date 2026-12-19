# Mentor Buddy — Security Hardening & Anti-Hacker Audit Checklist

Every real-world loophole common in EdTech / Supabase websites is explicitly closed below:

| # | Attack Vector / Loophole | How Hackers Exploit Normal Apps | How Mentor Buddy Closes It |
| --- | --- | --- | --- |
| 1 | **Privilege Escalation (Self-Admin Hack)** | Student opens DevTools and calls `supabase.from('profiles').update({ role: 'super_admin' })` | PostgreSQL `BEFORE UPDATE` trigger `prevent_profile_privilege_escalation()` raises `Forbidden` unless caller passes `is_super_admin()`. |
| 2 | **Owner Impersonation** | Even if someone somehow got `role = 'super_admin'`, they shouldn't gain owner rights | `is_super_admin()` checks BOTH `role = 'super_admin'` AND `lower(email) = 'antigravity2026.exe@gmail.com'` on every single SQL policy & RPC. |
| 3 | **CBT Answer-Key Peeking** | Inspecting Network tab JSON to copy `ans` index before submitting mock test | Students have ZERO `SELECT` permission on `paid_tests`. `start_cbt_attempt()` strips `ans` & `exp` on the server; `submit_cbt_attempt()` grades inside Postgres. |
| 4 | **Paid Notes / Q-Bank Scraping** | Calling Supabase REST API directly with anon key to download all paid notes | Strict RLS on `paid_notes` & `paid_qbank` verifies `has_paid_access()` server-side. Locked catalog uses `get_notes_catalog()` which omits `body`. |
| 5 | **UTR Replay / Double-Unlock Attack** | Submitting the same 12-digit UPI UTR twice or double-clicking Approve | `UNIQUE (utr_number)` + regex `^[0-9]{12}$` constraint on `payment_requests`, plus `SELECT ... FOR UPDATE` row locking inside `approve_payment_request()`. |
| 6 | **Fake Payment Approval Injection** | Student inserting a payment row with `status: 'approved'` directly via API | RLS `INSERT` policy strictly forces `WITH CHECK (auth.uid() = user_id AND status = 'pending')`. |
| 7 | **Daily Poll Bot / Score Rigging** | Submitting the same poll 100 times or submitting in 1ms with a script | `UNIQUE (poll_id, user_id)` prevents duplicate votes + `CHECK (time_taken_ms >= 300)` blocks instant bot scripts. |
| 8 | **Mentor Cross-Account Tampering** | Mentor A trying to edit Mentor B's photo, leads, or commissions | `mentor_update_own_photo()` matches `auth.uid()` email strictly; RLS on `mentor_interests` & `mentor_commissions` scopes rows strictly to matching `mentor_email`. |
| 9 | **Promo Code Table Scraping** | Listing all mentor emails & commission rates via public REST call | `promo_codes` has no public `SELECT`; students validate single codes via `validate_promo_code(p_code)` RPC which returns only `{ valid, code, discount_percent }`. |
| 10 | **Signup Bot & Email OTP Flooding** | Automated scripts exhausting Supabase free email quota | Hidden honeypot input + 1.5s client throttle + Cloudflare Turnstile CAPTCHA in Supabase Attack Protection. |
| 11 | **Clickjacking, XSS & MIME Sniffing** | Embedding site in invisible iframe or injecting malicious scripts | `public/_headers` enforces `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, HSTS, and strict CSP; zero `dangerouslySetInnerHTML` in React. |
| 12 | **Secret Key Leakage on GitHub** | Pushing `.env.local` or `service_role` keys to Git | `.gitignore` ignores all `.env*.local` files; frontend NEVER uses `service_role` key. |
