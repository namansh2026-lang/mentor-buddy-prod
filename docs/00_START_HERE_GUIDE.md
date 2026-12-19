# Mentor Buddy — Complete Zero-to-Live Master Guide (Arch Linux + Antigravity + Fresh Supabase + Cloudflare Pages)

Is guide ko step-by-step follow karo. Koi step skip mat karna — har step ke baad verify karo.

---

## PHASE 0: Required Installations Check (Arch Linux)

Agar pehle se installed hai toh skip kar sakte ho, warna terminal mein chalao:

```bash
sudo pacman -Syu
sudo pacman -S git nodejs npm pnpm github-cli unzip less
```

Check karo sab ready hai:
```bash
node -v && pnpm -v && git --version && gh --version
```

---

## PHASE 1: Zip Unzip karo aur Prototype Test karo (2 Minutes)

```bash
mkdir -p ~/projects
unzip ~/Downloads/mentor-buddy-antigravity-pro-pack.zip -d ~/projects
cd ~/projects/mentor-buddy-pro
```

Prototype test karne ke liye (optional quick preview):
```bash
cd ~/projects/mentor-buddy-pro/prototype
pnpm install
# Agar pnpm approve-builds maange:
# pnpm approve-builds   (press 'a' -> Enter -> 'y' -> Enter)
pnpm dev
```
Browser mein `http://localhost:5173` kholo — working reference prototype live dikhega! (`Ctrl + C` se band karo jab dekh lo.)

---

## PHASE 2: Brand-New Fresh Supabase Project Setup (5 Minutes — ₹0)

Purane broken Supabase project ko chhodo, ek fresh clean project banao:

1. Browser mein `https://supabase.com/dashboard` kholo (apni main Gmail `antigravity2026.exe@gmail.com` se login karo).
2. **New Project** click karo:
   - **Name:** `mentor-buddy-prod`
   - **Database Password:** Koi strong password save kar lo.
   - **Region:** **Mumbai (`ap-south-1`)** select karo (Indian NEET students ke liye sabse fast latency!).
   - **Plan:** Free (₹0/month).
3. Project ready hote hi **SQL Editor** (left sidebar) → **New Query** kholo:
   - Is zip folder ki file `supabase/01_FULL_PRODUCTION_SCHEMA.sql` ko poora copy karo, SQL Editor mein paste karo, aur **Run** daba do.
   - Niche **"Success. No rows returned"** aana chahiye (zero errors!).
4. Ab **Project Settings → API** (ya **Connect** button) mein jao aur ye 2 cheezein copy karo:
   - **Project URL** (`https://xxxxx.supabase.co`)
   - **Publishable / Anon Public Key** (`sb_publishable_...` ya `eyJ...`)
   *(Kabhi bhi `service_role` secret key frontend mein mat dalna!)*
5. **Authentication → Providers → Email** mein check karo:
   - **Enable Email provider:** ON
   - **Confirm email:** ON (taaki 6-digit OTP verification chale).
   - **Email Templates → Confirm signup** mein `{{ .Token }}` add kar do taaki email mein 6-digit OTP saaf dikhe.

---

## PHASE 3: Antigravity mein Master Prompt Chala kar Pro App Banwao

1. Apna **Antigravity IDE** kholo aur folder open karo:
   `~/projects/mentor-buddy-pro`
2. Apni `.env.local` file update karo (fresh Supabase keys daalo):
   ```env
   VITE_SUPABASE_URL=https://YOUR_NEW_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_NEW_PUBLISHABLE_ANON_KEY
   VITE_TURNSTILE_SITE_KEY=
   VITE_SUPER_ADMIN_EMAIL=antigravity2026.exe@gmail.com
   ```
3. File **`01_ANTIGRAVITY_MASTER_PROMPT.md`** kholo, `--- PROMPT START ---` se lekar `--- PROMPT END ---` tak poora copy karo aur Antigravity chat mein paste kar do!
4. Antigravity jab plan dikhaye ya kuch pooche, uska response mujhe bhej dena — main check karke exact next instruction bata dunga.
5. Jab Antigravity build complete kar de, terminal mein verify karo:
   ```bash
   npx tsc --noEmit
   pnpm build
   pnpm dev
   ```

---

## PHASE 4: Super Admin Account Activate karo (Guaranteed — 100% Auto-Lock)

1. Local site `http://localhost:5173` kholo → **Sign In → Create Account**.
2. Email: **`antigravity2026.exe@gmail.com`** aur apna strong password daal kar signup karo.
3. Email par aaya 6-digit OTP verify karo.
4. Kyunki humne `01_FULL_PRODUCTION_SCHEMA.sql` mein auto-promote trigger (`handle_new_user`) lagaya hai, tumhara account **banne ke 1 second ke andar automatically `super_admin` + `mentorship_pro`** ban jayega!
5. Refresh karo — sidebar mein **Super Admin** tab aur top bar mein **View: Super Admin** switcher turant dikhega!

---

## PHASE 5: Free Anti-Bot (Cloudflare Turnstile) + Free Hosting (Cloudflare Pages)

### A. Private GitHub Repo par Push karo
Apne final production folder ke andar chalao:
```bash
git init
git add .
git commit -m "feat: mentor buddy production v2 security hardened"
gh repo create mentor-buddy-prod --private --source=. --remote=origin --push
```

### B. Cloudflare Pages par ₹0 Live Deploy
1. `https://dash.cloudflare.com` kholo → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
2. Apna `mentor-buddy-prod` repo select karo:
   - **Framework preset:** `Vite`
   - **Build command:** `pnpm build`
   - **Build output directory:** `dist`
3. **Environment variables** mein add karo:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_SUPER_ADMIN_EMAIL` = `antigravity2026.exe@gmail.com`
   - `VITE_TURNSTILE_SITE_KEY` (neeche step C ke baad add karna)
4. **Save and Deploy** click karo → 60 seconds mein site live (`https://mentor-buddy-prod.pages.dev`)!

### C. Cloudflare Turnstile (Free Anti-Bot) Connect karo
1. Cloudflare Dashboard → **Turnstile** → **Add Widget**.
2. Domain mein apna `.pages.dev` (aur custom `.in` domain jab lo) add karo → **Managed** mode → Create.
3. **Site Key** ko Cloudflare Pages env var (`VITE_TURNSTILE_SITE_KEY`) mein daalo.
4. **Secret Key** ko **Supabase Dashboard → Authentication → Attack Protection → Enable CAPTCHA (Cloudflare Turnstile)** mein paste karke Save karo.

### D. Final Supabase Auth Redirect Lock
**Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL:** `https://mentor-buddy-prod.pages.dev`
- **Redirect URLs:** `https://mentor-buddy-prod.pages.dev/**` aur `http://localhost:5173/**`

---

## PHASE 6: Keep Supabase Free Tier Awake
Supabase Free projects 7 din tak zero database activity hone par auto-pause ho jate hain. Launch ke baad daily students login karenge toh kabhi pause nahi hoga; pre-launch testing ke dauran hafte mein ek baar site khol lena.
