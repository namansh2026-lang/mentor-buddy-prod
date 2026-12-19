import { createClient } from '@supabase/supabase-js';

export const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string) ||
  'https://iefpdlrvkxkecbbmivld.supabase.co';

export const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string) ||
  'sb_publishable_kCdqbyjCJqDZPPBCnqFX9w_WPoUDolg';

export const TURNSTILE_SITE_KEY =
  (import.meta.env.VITE_TURNSTILE_SITE_KEY as string) || '';

// Strict owner lock: only this email with the super_admin role gets full control
export const SUPER_ADMIN_EMAIL = (
  (import.meta.env.VITE_SUPER_ADMIN_EMAIL as string) ||
  'antigravity2026.exe@gmail.com'
)
  .trim()
  .toLowerCase();

export const supabase =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;
