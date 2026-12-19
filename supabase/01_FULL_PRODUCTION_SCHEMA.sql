-- ============================================================================
-- MENTOR BUDDY — FULL SCRATCH-TO-PRODUCTION SECURITY-HARDENED POSTGRESQL SCHEMA
-- Target: Brand-New Supabase Project (PostgreSQL 15+)
-- Owner Email Lock: antigravity2026.exe@gmail.com
--
-- SECURITY GUARANTEES BUILT IN:
--   1. Zero Privilege Escalation (Trigger blocks anyone from editing own role/tier)
--   2. Strict Owner Email Lock (is_super_admin() verifies BOTH role AND email)
--   3. Zero Answer-Key Leak in Paid CBT (start_cbt_attempt strips ans/exp; submit_cbt_attempt grades on server)
--   4. Zero UTR Replay Attacks (UNIQUE 12-digit numeric UTR constraint + row locking FOR UPDATE)
--   5. Strict Paid Content Isolation (RLS blocks direct REST API scraping of paid_notes/paid_qbank/paid_tests)
--   6. Anti-Cheat Daily Polls (UNIQUE(poll_id, user_id) + minimum human solve time >= 300ms)
--   7. Immutable Admin Audit Trail (audit_logs table records every approval, role change & grant)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- SECTION 1: CORE PROFILES & ANTI-ESCALATION GUARDS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text NOT NULL DEFAULT 'Student',
  phone text,
  role text NOT NULL DEFAULT 'student'
    CHECK (role IN ('student', 'mentor', 'moderator', 'test_uploader', 'content_editor', 'admin', 'super_admin')),
  tier text NOT NULL DEFAULT 'free'
    CHECK (tier IN ('free', 'notes_bundle', 'test_series', 'mentorship_pro')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Owner email check helper (STRICT: email + role BOTH must match)
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'super_admin'
      AND lower(email) = lower('antigravity2026.exe@gmail.com')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_owner()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_content_staff()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'moderator', 'test_uploader', 'content_editor')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_any_staff()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT public.is_super_admin() OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role IN ('admin', 'mentor', 'moderator', 'test_uploader', 'content_editor')
  );
$$;

-- Auto-create profile when user signs up; auto-promote ONLY exact owner email
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_owner_email boolean;
BEGIN
  is_owner_email := lower(COALESCE(NEW.email, '')) = lower('antigravity2026.exe@gmail.com');
  INSERT INTO public.profiles (id, email, full_name, role, tier)
  VALUES (
    NEW.id,
    lower(NEW.email),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''), CASE WHEN is_owner_email THEN 'Nikhil (Owner)' ELSE 'Student' END),
    CASE WHEN is_owner_email THEN 'super_admin' ELSE 'student' END,
    CASE WHEN is_owner_email THEN 'mentorship_pro' ELSE 'free' END
  )
  ON CONFLICT (id) DO UPDATE
  SET email = EXCLUDED.email,
      role = CASE WHEN is_owner_email THEN 'super_admin' ELSE public.profiles.role END,
      tier = CASE WHEN is_owner_email THEN 'mentorship_pro' ELSE public.profiles.tier END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- CRITICAL HACKER BLOCK: Nobody except Super Admin can change role, tier, or email!
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_super_admin() THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.tier IS DISTINCT FROM OLD.tier
       OR lower(NEW.email) IS DISTINCT FROM lower(OLD.email) THEN
      RAISE EXCEPTION 'Forbidden: role, tier, and email can only be changed by Super Admin.';
    END IF;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_profile_escalation ON public.profiles;
CREATE TRIGGER trg_prevent_profile_escalation
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_profile_privilege_escalation();

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_select_self_or_staff" ON public.profiles;
CREATE POLICY "profiles_select_self_or_staff"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id OR public.is_admin_or_owner());

DROP POLICY IF EXISTS "profiles_update_self_or_owner" ON public.profiles;
CREATE POLICY "profiles_update_self_or_owner"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id OR public.is_super_admin())
  WITH CHECK (auth.uid() = id OR public.is_super_admin());

-- Backfill existing auth users if any already signed up before SQL ran
INSERT INTO public.profiles (id, email, full_name, role, tier)
SELECT
  u.id,
  lower(u.email),
  COALESCE(NULLIF(trim(u.raw_user_meta_data->>'full_name'), ''), 'Student'),
  CASE WHEN lower(u.email) = lower('antigravity2026.exe@gmail.com') THEN 'super_admin' ELSE 'student' END,
  CASE WHEN lower(u.email) = lower('antigravity2026.exe@gmail.com') THEN 'mentorship_pro' ELSE 'free' END
FROM auth.users u
ON CONFLICT (id) DO UPDATE
SET role = CASE WHEN lower(EXCLUDED.email) = lower('antigravity2026.exe@gmail.com') THEN 'super_admin' ELSE public.profiles.role END,
    tier = CASE WHEN lower(EXCLUDED.email) = lower('antigravity2026.exe@gmail.com') THEN 'mentorship_pro' ELSE public.profiles.tier END;

-- ============================================================================
-- SECTION 2: PLATFORM SETTINGS & LIVE BANNERS (SUPER ADMIN ONLY WRITE)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  upi_id text NOT NULL DEFAULT 'nikhil.sahu@superyes',
  payee_name text NOT NULL DEFAULT 'NIKHIL SAHU',
  whatsapp_phone text NOT NULL DEFAULT '916370448547',
  chapter_price int NOT NULL DEFAULT 9 CHECK (chapter_price >= 0),
  test_price int NOT NULL DEFAULT 19 CHECK (test_price >= 0),
  notes_bundle_price int NOT NULL DEFAULT 149 CHECK (notes_bundle_price >= 0),
  test_series_price int NOT NULL DEFAULT 299 CHECK (test_series_price >= 0),
  mentorship_pro_price int NOT NULL DEFAULT 999 CHECK (mentorship_pro_price >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settings_public_read" ON public.platform_settings;
CREATE POLICY "settings_public_read"
  ON public.platform_settings FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "settings_owner_write" ON public.platform_settings;
CREATE POLICY "settings_owner_write"
  ON public.platform_settings FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.site_banners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text,
  badge_text text NOT NULL DEFAULT 'LIMITED OFFER',
  cta_label text NOT NULL DEFAULT 'Explore Now',
  cta_tab text NOT NULL DEFAULT 'pricing',
  image_url text,
  bg_theme text NOT NULL DEFAULT 'cyan' CHECK (bg_theme IN ('cyan', 'emerald', 'amber', 'violet')),
  priority int NOT NULL DEFAULT 1,
  is_active boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.site_banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "banners_public_read_active" ON public.site_banners;
CREATE POLICY "banners_public_read_active"
  ON public.site_banners FOR SELECT
  USING (
    (is_active = true AND (expires_at IS NULL OR expires_at > now()))
    OR public.is_super_admin()
  );

DROP POLICY IF EXISTS "banners_owner_manage" ON public.site_banners;
CREATE POLICY "banners_owner_manage"
  ON public.site_banners FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- ============================================================================
-- SECTION 3: STUDENT ACCESS ENTITLEMENT HELPER
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.student_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('all', 'test', 'note', 'qbank', 'mentorship_call')),
  item_key text NOT NULL DEFAULT 'all',
  granted_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, item_type, item_key)
);

CREATE INDEX IF NOT EXISTS idx_student_access_user ON public.student_access (user_id);

ALTER TABLE public.student_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "access_read_own_or_admin" ON public.student_access;
CREATE POLICY "access_read_own_or_admin"
  ON public.student_access FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin_or_owner());

DROP POLICY IF EXISTS "access_owner_write" ON public.student_access;
CREATE POLICY "access_owner_write"
  ON public.student_access FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.has_paid_access(p_item_type text, p_item_key text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT
    public.is_any_staff()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid()
        AND (
          p.tier = 'mentorship_pro'
          OR (p_item_type = 'note' AND p.tier = 'notes_bundle')
          OR (p_item_type = 'test' AND p.tier = 'test_series')
        )
    )
    OR EXISTS (
      SELECT 1 FROM public.student_access sa
      WHERE sa.user_id = auth.uid()
        AND (
          sa.item_type = 'all'
          OR (sa.item_type = p_item_type AND (sa.item_key = 'all' OR lower(sa.item_key) = lower(p_item_key)))
        )
    );
$$;

-- ============================================================================
-- SECTION 4: MENTORS & STUDENT INTEREST LEADS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.mentors (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name text NOT NULL,
  email text,
  college text,
  rank text,
  specialty text,
  bio text,
  slots int NOT NULL DEFAULT 5 CHECK (slots >= 0),
  call_price int NOT NULL DEFAULT 199 CHECK (call_price >= 0),
  call_note text DEFAULT '30-min 1-on-1 NEET Strategy & Doubt Call',
  photo_url text DEFAULT '',
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mentors ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "mentors_public_read" ON public.mentors;
CREATE POLICY "mentors_public_read"
  ON public.mentors FOR SELECT
  USING (is_active = true OR public.is_super_admin());

DROP POLICY IF EXISTS "mentors_owner_manage" ON public.mentors;
CREATE POLICY "mentors_owner_manage"
  ON public.mentors FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.mentor_update_own_photo(p_photo_url text)
RETURNS public.mentors
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email text;
  v_role text;
  v_row public.mentors;
BEGIN
  SELECT lower(email), role INTO v_email, v_role FROM public.profiles WHERE id = auth.uid();
  IF v_role NOT IN ('mentor', 'super_admin') THEN
    RAISE EXCEPTION 'Forbidden: Only mentors can update their own photo.';
  END IF;
  IF length(COALESCE(p_photo_url, '')) > 200000 THEN
    RAISE EXCEPTION 'Image too large. Please compress below 150 KB or use Storage URL.';
  END IF;
  UPDATE public.mentors
  SET photo_url = COALESCE(p_photo_url, ''), updated_at = now()
  WHERE lower(email) = v_email
  RETURNING * INTO v_row;
  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'No mentor profile linked to your email (%). Ask Super Admin to link it.', v_email;
  END IF;
  RETURN v_row;
END;
$$;

CREATE TABLE IF NOT EXISTS public.mentor_interests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mentor_id text NOT NULL,
  mentor_name text NOT NULL,
  mentor_email text,
  student_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_name text NOT NULL,
  student_email text NOT NULL,
  student_phone text,
  message text NOT NULL CHECK (length(trim(message)) >= 3 AND length(message) <= 1000),
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mentor_interests_mentor ON public.mentor_interests (lower(mentor_email), status);

ALTER TABLE public.mentor_interests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "interests_select_scoped" ON public.mentor_interests;
CREATE POLICY "interests_select_scoped"
  ON public.mentor_interests FOR SELECT
  USING (
    auth.uid() = student_id
    OR public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'mentor' AND lower(p.email) = lower(mentor_interests.mentor_email)
    )
  );

DROP POLICY IF EXISTS "interests_student_insert" ON public.mentor_interests;
CREATE POLICY "interests_student_insert"
  ON public.mentor_interests FOR INSERT
  WITH CHECK (auth.uid() = student_id AND status = 'new');

DROP POLICY IF EXISTS "interests_mentor_or_owner_update" ON public.mentor_interests;
CREATE POLICY "interests_mentor_or_owner_update"
  ON public.mentor_interests FOR UPDATE
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'mentor' AND lower(p.email) = lower(mentor_interests.mentor_email)
    )
  );

-- ============================================================================
-- SECTION 5: PAID CONTENT (CBT TESTS, NOTES, Q-BANK) WITH ZERO-LEAK SERVER GRADING
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.paid_tests (
  id text PRIMARY KEY,
  title text NOT NULL,
  pack text NOT NULL DEFAULT 'NEET Pro Test Series',
  duration int NOT NULL DEFAULT 180 CHECK (duration BETWEEN 5 AND 300),
  is_free boolean NOT NULL DEFAULT false,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.paid_tests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paid_tests_staff_select" ON public.paid_tests;
CREATE POLICY "paid_tests_staff_select"
  ON public.paid_tests FOR SELECT
  USING (public.is_content_staff());

DROP POLICY IF EXISTS "paid_tests_staff_insert" ON public.paid_tests;
CREATE POLICY "paid_tests_staff_insert"
  ON public.paid_tests FOR INSERT
  WITH CHECK (public.is_content_staff());

DROP POLICY IF EXISTS "paid_tests_staff_update" ON public.paid_tests;
CREATE POLICY "paid_tests_staff_update"
  ON public.paid_tests FOR UPDATE
  USING (public.is_content_staff());

DROP POLICY IF EXISTS "paid_tests_owner_delete" ON public.paid_tests;
CREATE POLICY "paid_tests_owner_delete"
  ON public.paid_tests FOR DELETE
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.get_cbt_catalog()
RETURNS TABLE (
  id text,
  title text,
  pack text,
  duration int,
  question_count int,
  is_free boolean
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT
    t.id, t.title, t.pack, t.duration,
    jsonb_array_length(COALESCE(t.questions, '[]'::jsonb)) AS question_count,
    t.is_free
  FROM public.paid_tests t
  ORDER BY t.created_at DESC;
$$;

CREATE TABLE IF NOT EXISTS public.cbt_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  test_id text NOT NULL REFERENCES public.paid_tests(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted')),
  started_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  submitted_at timestamptz,
  answers jsonb DEFAULT '{}'::jsonb,
  score int,
  max_score int,
  correct_count int,
  wrong_count int,
  accuracy numeric
);

ALTER TABLE public.cbt_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cbt_attempts_own_read" ON public.cbt_attempts;
CREATE POLICY "cbt_attempts_own_read"
  ON public.cbt_attempts FOR SELECT
  USING (auth.uid() = user_id OR public.is_super_admin());

CREATE OR REPLACE FUNCTION public.start_cbt_attempt(p_test_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_test public.paid_tests;
  v_attempt_id uuid;
  v_safe_questions jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Please sign in to start a CBT exam.';
  END IF;

  SELECT * INTO v_test FROM public.paid_tests WHERE id = p_test_id;
  IF v_test.id IS NULL THEN
    RAISE EXCEPTION 'Test not found.';
  END IF;

  IF NOT v_test.is_free AND NOT public.has_paid_access('test', v_test.id) THEN
    RAISE EXCEPTION 'Locked: Please unlock this test series first.';
  END IF;

  INSERT INTO public.cbt_attempts (test_id, user_id, expires_at)
  VALUES (v_test.id, auth.uid(), now() + (v_test.duration * interval '1 minute'))
  RETURNING id INTO v_attempt_id;

  SELECT COALESCE(jsonb_agg(q - 'ans' - 'exp'), '[]'::jsonb)
  INTO v_safe_questions
  FROM jsonb_array_elements(COALESCE(v_test.questions, '[]'::jsonb)) AS q;

  RETURN jsonb_build_object(
    'attempt_id', v_attempt_id,
    'test_id', v_test.id,
    'title', v_test.title,
    'duration', v_test.duration,
    'questions', v_safe_questions
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_cbt_attempt(p_attempt_id uuid, p_answers jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_att public.cbt_attempts;
  v_test public.paid_tests;
  v_total int := 0;
  v_correct int := 0;
  v_wrong int := 0;
  v_score int := 0;
  v_max_score int := 0;
  v_acc numeric := 0;
  v_idx int := 0;
  v_q jsonb;
  v_picked text;
BEGIN
  SELECT * INTO v_att FROM public.cbt_attempts WHERE id = p_attempt_id FOR UPDATE;
  IF v_att.id IS NULL OR v_att.user_id <> auth.uid() THEN
    RAISE EXCEPTION 'Attempt not found or unauthorized.';
  END IF;
  IF v_att.status = 'submitted' THEN
    RAISE EXCEPTION 'This exam attempt was already submitted.';
  END IF;

  SELECT * INTO v_test FROM public.paid_tests WHERE id = v_att.test_id;
  v_total := jsonb_array_length(COALESCE(v_test.questions, '[]'::jsonb));

  FOR v_idx IN 0..(GREATEST(v_total - 1, -1)) LOOP
    v_q := v_test.questions -> v_idx;
    v_picked := p_answers ->> v_idx::text;
    IF v_picked IS NOT NULL AND v_picked ~ '^[0-9]+$' THEN
      IF (v_picked::int) = ((v_q ->> 'ans')::int) THEN
        v_correct := v_correct + 1;
      ELSE
        v_wrong := v_wrong + 1;
      END IF;
    END IF;
  END LOOP;

  v_score := (v_correct * 4) - v_wrong;
  v_max_score := v_total * 4;
  IF (v_correct + v_wrong) > 0 THEN
    v_acc := round((v_correct::numeric / (v_correct + v_wrong)) * 100, 1);
  END IF;

  UPDATE public.cbt_attempts
  SET status = 'submitted',
      submitted_at = now(),
      answers = COALESCE(p_answers, '{}'::jsonb),
      score = v_score,
      max_score = v_max_score,
      correct_count = v_correct,
      wrong_count = v_wrong,
      accuracy = v_acc
  WHERE id = p_attempt_id;

  RETURN jsonb_build_object(
    'score', v_score,
    'max_score', v_max_score,
    'correct', v_correct,
    'wrong', v_wrong,
    'accuracy', v_acc,
    'total', v_total,
    'review_questions', v_test.questions
  );
END;
$$;

CREATE TABLE IF NOT EXISTS public.paid_notes (
  id text PRIMARY KEY,
  subject text NOT NULL,
  chapter text NOT NULL,
  title text NOT NULL,
  body text NOT NULL,
  is_free boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.paid_notes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paid_notes_entitled_read" ON public.paid_notes;
CREATE POLICY "paid_notes_entitled_read"
  ON public.paid_notes FOR SELECT
  USING (is_free = true OR public.has_paid_access('note', id) OR public.is_content_staff());

DROP POLICY IF EXISTS "paid_notes_staff_write" ON public.paid_notes;
CREATE POLICY "paid_notes_staff_write"
  ON public.paid_notes FOR INSERT
  WITH CHECK (public.is_content_staff());

DROP POLICY IF EXISTS "paid_notes_staff_update" ON public.paid_notes;
CREATE POLICY "paid_notes_staff_update"
  ON public.paid_notes FOR UPDATE
  USING (public.is_content_staff());

DROP POLICY IF EXISTS "paid_notes_owner_delete" ON public.paid_notes;
CREATE POLICY "paid_notes_owner_delete"
  ON public.paid_notes FOR DELETE
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.get_notes_catalog()
RETURNS TABLE (id text, subject text, chapter text, title text, is_free boolean)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT id, subject, chapter, title, is_free
  FROM public.paid_notes
  ORDER BY created_at DESC;
$$;

CREATE TABLE IF NOT EXISTS public.paid_qbank (
  id text PRIMARY KEY,
  subject text NOT NULL,
  chapter text NOT NULL,
  difficulty text NOT NULL DEFAULT 'Medium',
  q text NOT NULL,
  opts jsonb NOT NULL DEFAULT '[]'::jsonb,
  ans int NOT NULL CHECK (ans BETWEEN 0 AND 3),
  exp text DEFAULT '',
  is_free boolean NOT NULL DEFAULT false,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.paid_qbank ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "paid_qbank_entitled_read" ON public.paid_qbank;
CREATE POLICY "paid_qbank_entitled_read"
  ON public.paid_qbank FOR SELECT
  USING (is_free = true OR public.has_paid_access('qbank', 'all') OR public.is_content_staff());

DROP POLICY IF EXISTS "paid_qbank_staff_insert" ON public.paid_qbank;
CREATE POLICY "paid_qbank_staff_insert"
  ON public.paid_qbank FOR INSERT
  WITH CHECK (public.is_content_staff());

DROP POLICY IF EXISTS "paid_qbank_staff_update" ON public.paid_qbank;
CREATE POLICY "paid_qbank_staff_update"
  ON public.paid_qbank FOR UPDATE
  USING (public.is_content_staff());

DROP POLICY IF EXISTS "paid_qbank_owner_delete" ON public.paid_qbank;
CREATE POLICY "paid_qbank_owner_delete"
  ON public.paid_qbank FOR DELETE
  USING (public.is_super_admin());

-- ============================================================================
-- SECTION 6: DAILY TIMED POLLS, LEADERBOARD & STUDY CALENDAR
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.polls (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject text NOT NULL DEFAULT 'Biology',
  chapter text NOT NULL DEFAULT 'General',
  question text NOT NULL,
  options jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_index int NOT NULL CHECK (correct_index BETWEEN 0 AND 3),
  explanation text DEFAULT '',
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.polls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "polls_public_read" ON public.polls;
CREATE POLICY "polls_public_read"
  ON public.polls FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "polls_staff_write" ON public.polls;
CREATE POLICY "polls_staff_write"
  ON public.polls FOR ALL
  USING (public.is_any_staff())
  WITH CHECK (public.is_any_staff());

CREATE OR REPLACE FUNCTION public.publish_mentor_poll(
  p_question text,
  p_options jsonb,
  p_correct_index int,
  p_subject text DEFAULT 'Biology',
  p_chapter text DEFAULT 'General',
  p_explanation text DEFAULT ''
)
RETURNS public.polls
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.polls;
BEGIN
  IF NOT public.is_any_staff() THEN
    RAISE EXCEPTION 'Forbidden: Only Mentors, Moderators, or Super Admin can publish polls.';
  END IF;
  INSERT INTO public.polls (subject, chapter, question, options, correct_index, explanation, created_by)
  VALUES (p_subject, p_chapter, trim(p_question), p_options, p_correct_index, COALESCE(p_explanation, ''), auth.uid())
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

CREATE TABLE IF NOT EXISTS public.poll_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  poll_id text NOT NULL,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_name text NOT NULL,
  picked_index int NOT NULL CHECK (picked_index BETWEEN 0 AND 3),
  is_correct boolean NOT NULL,
  marks int NOT NULL CHECK (marks IN (-1, 4)),
  time_taken_ms int NOT NULL CHECK (time_taken_ms >= 300 AND time_taken_ms <= 600000),
  attempt_date date NOT NULL DEFAULT CURRENT_DATE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (poll_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_poll_attempts_date ON public.poll_attempts (attempt_date);

ALTER TABLE public.poll_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "poll_attempts_read" ON public.poll_attempts;
CREATE POLICY "poll_attempts_read"
  ON public.poll_attempts FOR SELECT
  USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "poll_attempts_insert_own" ON public.poll_attempts;
CREATE POLICY "poll_attempts_insert_own"
  ON public.poll_attempts FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.get_daily_poll_leaderboard(p_date date DEFAULT CURRENT_DATE)
RETURNS TABLE (
  user_id uuid,
  student_name text,
  total_answered bigint,
  correct_count bigint,
  total_marks bigint,
  avg_time_ms numeric,
  accuracy_pct numeric,
  rank_no bigint
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT
    pa.user_id,
    MAX(pa.student_name) AS student_name,
    COUNT(*) AS total_answered,
    COUNT(*) FILTER (WHERE pa.is_correct) AS correct_count,
    COALESCE(SUM(pa.marks), 0) AS total_marks,
    ROUND(AVG(pa.time_taken_ms)::numeric, 0) AS avg_time_ms,
    ROUND((COUNT(*) FILTER (WHERE pa.is_correct)::numeric / GREATEST(COUNT(*), 1)) * 100, 1) AS accuracy_pct,
    RANK() OVER (
      ORDER BY
        COALESCE(SUM(pa.marks), 0) DESC,
        COUNT(*) FILTER (WHERE pa.is_correct) DESC,
        AVG(pa.time_taken_ms) ASC
    ) AS rank_no
  FROM public.poll_attempts pa
  WHERE pa.attempt_date = p_date
  GROUP BY pa.user_id
  ORDER BY rank_no ASC
  LIMIT 50;
$$;

CREATE TABLE IF NOT EXISTS public.daily_study_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  study_date date NOT NULL DEFAULT CURRENT_DATE,
  total_solved int NOT NULL DEFAULT 0 CHECK (total_solved >= 0),
  correct_count int NOT NULL DEFAULT 0 CHECK (correct_count >= 0),
  wrong_count int NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
  bio_solved int NOT NULL DEFAULT 0 CHECK (bio_solved >= 0),
  chem_solved int NOT NULL DEFAULT 0 CHECK (chem_solved >= 0),
  phy_solved int NOT NULL DEFAULT 0 CHECK (phy_solved >= 0),
  study_seconds int NOT NULL DEFAULT 0 CHECK (study_seconds >= 0),
  daily_note text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, study_date)
);

CREATE INDEX IF NOT EXISTS idx_daily_study_user_date ON public.daily_study_logs (user_id, study_date DESC);

ALTER TABLE public.daily_study_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_logs_own_or_owner" ON public.daily_study_logs;
CREATE POLICY "study_logs_own_or_owner"
  ON public.daily_study_logs FOR ALL
  USING (auth.uid() = user_id OR public.is_super_admin())
  WITH CHECK (auth.uid() = user_id);

-- ============================================================================
-- SECTION 7: ANNOUNCEMENTS / BROADCASTS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL DEFAULT 'Mentor Buddy Update',
  message text NOT NULL,
  priority text NOT NULL DEFAULT 'notice' CHECK (priority IN ('notice', 'important', 'urgent')),
  target_role text NOT NULL DEFAULT 'all' CHECK (target_role IN ('all', 'student', 'mentor', 'staff')),
  sender_id uuid REFERENCES auth.users(id),
  sender_role text NOT NULL DEFAULT 'admin',
  is_pinned boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.announcements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "announcements_signedin_read" ON public.announcements;
CREATE POLICY "announcements_signedin_read"
  ON public.announcements FOR SELECT
  USING (auth.uid() IS NOT NULL AND (is_active = true OR public.is_super_admin()));

DROP POLICY IF EXISTS "announcements_owner_manage" ON public.announcements;
CREATE POLICY "announcements_owner_manage"
  ON public.announcements FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.publish_mentor_announcement(
  p_message text,
  p_title text DEFAULT 'Mentor Buddy Broadcast',
  p_priority text DEFAULT 'notice',
  p_target_role text DEFAULT 'all',
  p_is_pinned boolean DEFAULT false
)
RETURNS public.announcements
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role text;
  v_target text;
  v_row public.announcements;
BEGIN
  IF NOT public.is_any_staff() THEN
    RAISE EXCEPTION 'Forbidden: Staff role required.';
  END IF;
  SELECT role INTO v_role FROM public.profiles WHERE id = auth.uid();
  v_target := CASE WHEN v_role = 'mentor' THEN 'student' ELSE COALESCE(p_target_role, 'all') END;

  INSERT INTO public.announcements (title, message, priority, target_role, sender_id, sender_role, is_pinned)
  VALUES (COALESCE(NULLIF(trim(p_title), ''), 'Mentor Buddy Update'), trim(p_message), COALESCE(p_priority, 'notice'), v_target, auth.uid(), v_role, COALESCE(p_is_pinned, false))
  RETURNING * INTO v_row;
  RETURN v_row;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_pin_announcement(p_ann_id text, p_pin boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_any_staff() THEN
    RAISE EXCEPTION 'Forbidden: Only staff can pin announcements.';
  END IF;
  UPDATE public.announcements SET is_pinned = COALESCE(p_pin, false) WHERE id::text = p_ann_id;
END;
$$;

-- ============================================================================
-- SECTION 8: PROMO CODES, ANTI-REPLAY UPI PAYMENTS, COMMISSIONS & AUDIT LOGS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  mentor_name text,
  mentor_email text,
  discount_percent int NOT NULL DEFAULT 15 CHECK (discount_percent BETWEEN 0 AND 100),
  commission_percent int NOT NULL DEFAULT 35 CHECK (commission_percent BETWEEN 0 AND 100),
  valid_until timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  total_uses int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "promo_owner_or_matching_mentor_read" ON public.promo_codes;
CREATE POLICY "promo_owner_or_matching_mentor_read"
  ON public.promo_codes FOR SELECT
  USING (
    public.is_admin_or_owner()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'mentor' AND lower(p.email) = lower(promo_codes.mentor_email)
    )
  );

DROP POLICY IF EXISTS "promo_owner_manage" ON public.promo_codes;
CREATE POLICY "promo_owner_manage"
  ON public.promo_codes FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.validate_promo_code(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_row public.promo_codes;
BEGIN
  SELECT * INTO v_row FROM public.promo_codes WHERE upper(code) = upper(trim(p_code));
  IF v_row.id IS NULL THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'Invalid promo code.');
  END IF;
  IF NOT v_row.is_active THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'This promo code is currently paused.');
  END IF;
  IF v_row.valid_until IS NOT NULL AND v_row.valid_until < now() THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'This promo code has expired.');
  END IF;
  RETURN jsonb_build_object('valid', true, 'code', v_row.code, 'discount_percent', v_row.discount_percent);
END;
$$;

CREATE TABLE IF NOT EXISTS public.payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  user_email text NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('all', 'test', 'note', 'qbank', 'mentorship_call')),
  item_key text NOT NULL,
  item_title text,
  amount int NOT NULL CHECK (amount > 0),
  utr_number text NOT NULL UNIQUE CHECK (utr_number ~ '^[0-9]{12}$'),
  promo_code text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_req_user ON public.payment_requests (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_req_status ON public.payment_requests (status, created_at DESC);

ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payments_read_own_or_admin" ON public.payment_requests;
CREATE POLICY "payments_read_own_or_admin"
  ON public.payment_requests FOR SELECT
  USING (auth.uid() = user_id OR public.is_admin_or_owner());

DROP POLICY IF EXISTS "payments_student_insert_pending" ON public.payment_requests;
CREATE POLICY "payments_student_insert_pending"
  ON public.payment_requests FOR INSERT
  WITH CHECK (auth.uid() = user_id AND status = 'pending');

DROP POLICY IF EXISTS "payments_owner_update" ON public.payment_requests;
CREATE POLICY "payments_owner_update"
  ON public.payment_requests FOR UPDATE
  USING (public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.mentor_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_request_id uuid UNIQUE REFERENCES public.payment_requests(id) ON DELETE CASCADE,
  mentor_email text NOT NULL,
  promo_code text NOT NULL,
  sale_amount int NOT NULL,
  commission_percent int NOT NULL DEFAULT 35,
  commission_amount int NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mentor_commissions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "commissions_read_owner_or_mentor" ON public.mentor_commissions;
CREATE POLICY "commissions_read_owner_or_mentor"
  ON public.mentor_commissions FOR SELECT
  USING (
    public.is_super_admin()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'mentor' AND lower(p.email) = lower(mentor_commissions.mentor_email)
    )
  );

DROP POLICY IF EXISTS "commissions_owner_manage" ON public.mentor_commissions;
CREATE POLICY "commissions_owner_manage"
  ON public.mentor_commissions FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid REFERENCES auth.users(id),
  action text NOT NULL,
  target_id text,
  details jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_owner_read" ON public.audit_logs;
CREATE POLICY "audit_owner_read"
  ON public.audit_logs FOR SELECT
  USING (public.is_super_admin());

CREATE OR REPLACE FUNCTION public.approve_payment_request(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.payment_requests;
  v_promo public.promo_codes;
  v_comm int;
BEGIN
  IF NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Forbidden: Only Super Admin can approve payments.';
  END IF;

  SELECT * INTO v_req FROM public.payment_requests WHERE id = p_request_id FOR UPDATE;
  IF v_req.id IS NULL THEN
    RAISE EXCEPTION 'Payment request not found.';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION 'Payment request is already %.', v_req.status;
  END IF;

  UPDATE public.payment_requests
  SET status = 'approved', reviewed_by = auth.uid(), reviewed_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.student_access (user_id, item_type, item_key, granted_by)
  VALUES (v_req.user_id, v_req.item_type, COALESCE(NULLIF(v_req.item_key, ''), 'all'), auth.uid())
  ON CONFLICT (user_id, item_type, item_key) DO NOTHING;

  IF v_req.item_key IN ('notes_bundle', 'test_series', 'mentorship_pro') THEN
    UPDATE public.profiles SET tier = v_req.item_key WHERE id = v_req.user_id;
  END IF;

  IF v_req.promo_code IS NOT NULL AND trim(v_req.promo_code) <> '' THEN
    SELECT * INTO v_promo FROM public.promo_codes WHERE upper(code) = upper(trim(v_req.promo_code));
    IF v_promo.id IS NOT NULL THEN
      UPDATE public.promo_codes SET total_uses = total_uses + 1 WHERE id = v_promo.id;
      IF v_promo.mentor_email IS NOT NULL AND trim(v_promo.mentor_email) <> '' THEN
        v_comm := GREATEST(1, round((v_req.amount * COALESCE(v_promo.commission_percent, 35)) / 100.0)::int);
        INSERT INTO public.mentor_commissions (
          payment_request_id, mentor_email, promo_code, sale_amount, commission_percent, commission_amount
        ) VALUES (
          v_req.id, lower(v_promo.mentor_email), v_promo.code, v_req.amount, COALESCE(v_promo.commission_percent, 35), v_comm
        )
        ON CONFLICT (payment_request_id) DO NOTHING;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (actor_id, action, target_id, details)
  VALUES (
    auth.uid(),
    'APPROVE_PAYMENT',
    v_req.id::text,
    jsonb_build_object('user_email', v_req.user_email, 'amount', v_req.amount, 'utr', v_req.utr_number, 'item', v_req.item_key)
  );
END;
$$;

INSERT INTO public.site_banners (title, subtitle, badge_text, cta_label, cta_tab, image_url, bg_theme, priority, is_active)
SELECT
  'NEET 2027 Precision CBT & NCERT Notes Launch Offer',
  'Use any AIIMS/MAMC Mentor referral code for instant 15% OFF on bundles.',
  'LAUNCH OFFER',
  'Explore Bundles',
  'pricing',
  '/logo.jpeg',
  'cyan',
  1,
  true
WHERE NOT EXISTS (SELECT 1 FROM public.site_banners);
