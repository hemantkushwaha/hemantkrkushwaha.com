/**
 * Isolated Server-Side Supabase Client for the Generative AI Learning Hub (LMS)
 *
 * SECURITY & ISOLATION DIRECTIVES:
 * - Strictly server-side ONLY. Never import this file into React/Vite browser bundles.
 * - Uses ONLY dedicated LMS environment variables:
 *     - LMS_SUPABASE_URL
 *     - LMS_SUPABASE_ANON_KEY
 *     - LMS_SUPABASE_SERVICE_ROLE_KEY
 * - NEVER falls back to the main website Supabase configuration
 *   (VITE_SUPABASE_URL, SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY).
 * - Never logs or exposes LMS_SUPABASE_SERVICE_ROLE_KEY.
 * - Auth password/OTP/refresh operations use `createFreshLmsAuthSupabaseClient()` so user JWTs
 *   never mutate the cached LMS service_role client's Authorization header.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedLmsServerClient: SupabaseClient | null = null;
let cachedLmsConfigSignature: string | null = null;

export function getLmsSupabaseUrl(): string {
  return (process.env.LMS_SUPABASE_URL || '').trim();
}

export function getLmsSupabaseAnonKey(): string {
  return (process.env.LMS_SUPABASE_ANON_KEY || '').trim();
}

export function getLmsSupabaseServiceRoleKey(): string {
  return (process.env.LMS_SUPABASE_SERVICE_ROLE_KEY || '').trim();
}

export function getLmsSupabaseMissingConfigVars(
  required: ('LMS_SUPABASE_URL' | 'LMS_SUPABASE_ANON_KEY' | 'LMS_SUPABASE_SERVICE_ROLE_KEY')[] = [
    'LMS_SUPABASE_URL',
    'LMS_SUPABASE_ANON_KEY',
    'LMS_SUPABASE_SERVICE_ROLE_KEY',
  ]
): string[] {
  const missing: string[] = [];
  if (required.includes('LMS_SUPABASE_URL') && !getLmsSupabaseUrl()) {
    missing.push('LMS_SUPABASE_URL');
  }
  if (required.includes('LMS_SUPABASE_ANON_KEY') && !getLmsSupabaseAnonKey()) {
    missing.push('LMS_SUPABASE_ANON_KEY');
  }
  if (required.includes('LMS_SUPABASE_SERVICE_ROLE_KEY') && !getLmsSupabaseServiceRoleKey()) {
    missing.push('LMS_SUPABASE_SERVICE_ROLE_KEY');
  }
  return missing;
}

export function getLmsSupabaseConfigErrorMessage(
  required: ('LMS_SUPABASE_URL' | 'LMS_SUPABASE_ANON_KEY' | 'LMS_SUPABASE_SERVICE_ROLE_KEY')[] = [
    'LMS_SUPABASE_URL',
    'LMS_SUPABASE_ANON_KEY',
    'LMS_SUPABASE_SERVICE_ROLE_KEY',
  ]
): string {
  const missing = getLmsSupabaseMissingConfigVars(required);
  if (missing.length === 0) {
    return 'LMS Supabase client is configured.';
  }
  return `LMS Supabase configuration is missing required environment variable(s): ${missing.join(', ')}.`;
}

export function isLmsSupabaseAuthConfigured(): boolean {
  return getLmsSupabaseMissingConfigVars([
    'LMS_SUPABASE_URL',
    'LMS_SUPABASE_ANON_KEY',
    'LMS_SUPABASE_SERVICE_ROLE_KEY',
  ]).length === 0;
}

/**
 * Returns a server-side LMS Supabase client with service_role privileges.
 * Returns null if LMS_SUPABASE_URL or LMS_SUPABASE_SERVICE_ROLE_KEY is missing.
 * Never falls back to the main website Supabase project.
 */
export function getLmsServerSupabaseClient(): SupabaseClient | null {
  const url = getLmsSupabaseUrl();
  const serviceRoleKey = getLmsSupabaseServiceRoleKey();

  if (!url || !serviceRoleKey) {
    cachedLmsServerClient = null;
    cachedLmsConfigSignature = null;
    return null;
  }

  const signature = `${url}::${serviceRoleKey.length}`;
  if (!cachedLmsServerClient || cachedLmsConfigSignature !== signature) {
    cachedLmsServerClient = createClient(url, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedLmsConfigSignature = signature;
  }

  return cachedLmsServerClient;
}

/**
 * Creates a short-lived, non-persisting LMS Supabase client using LMS_SUPABASE_ANON_KEY
 * for password sign-in, signup, OTP verification, password reset, and session refresh.
 * Returns null if LMS_SUPABASE_URL or LMS_SUPABASE_ANON_KEY is missing.
 * Never falls back to the main website Supabase project.
 */
export function createFreshLmsAuthSupabaseClient(): SupabaseClient | null {
  const url = getLmsSupabaseUrl();
  const anonKey = getLmsSupabaseAnonKey();
  if (!url || !anonKey) {
    return null;
  }
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
