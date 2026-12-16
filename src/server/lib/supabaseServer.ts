/**
 * Server-Side Supabase Client (Administrative / Ingestion / LMS Persistence Boundary)
 *
 * Hemant Kumar Kushwaha Knowledge Platform (hemantkrkushwaha.com)
 *
 * SECURITY DIRECTIVE:
 * - This module is STRICTLY server-side.
 * - Never import this file into any React/Vite client-side components.
 * - Uses SUPABASE_SECRET_KEY exclusively in Node.js environment.
 * - Never logs or exposes SUPABASE_SECRET_KEY.
 * - Auth password/OTP operations use `createFreshAuthSupabaseClient()` so the shared
 *   service_role singleton's Authorization header is never mutated by a user JWT.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';

let cachedServerClient: SupabaseClient | null = null;
let cachedConfigSignature: string | null = null;

export function getSupabaseUrl(): string {
  return (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
}

export function getSupabaseSecretKey(): string {
  return (process.env.SUPABASE_SECRET_KEY || '').trim();
}

export function getSupabasePublishableKey(): string {
  return (
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_DEFAULT_KEY ||
    ''
  ).trim();
}

/**
 * Returns a server-side Supabase client with service_role privileges.
 * Never mutates auth session state on this client.
 */
export function getServerSupabaseClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const secretKey = getSupabaseSecretKey();

  if (!url || !secretKey) {
    cachedServerClient = null;
    cachedConfigSignature = null;
    return null;
  }

  const signature = `${url}::${secretKey.length}`;
  if (!cachedServerClient || cachedConfigSignature !== signature) {
    cachedServerClient = createClient(url, secretKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    cachedConfigSignature = signature;
  }

  return cachedServerClient;
}

/**
 * Creates a short-lived, non-persisting Supabase client for password sign-in,
 * signup, or OTP verification so user sessions never taint the cached service_role client.
 */
export function createFreshAuthSupabaseClient(): SupabaseClient | null {
  const url = getSupabaseUrl();
  const key = getSupabasePublishableKey() || getSupabaseSecretKey();
  if (!url || !key) {
    return null;
  }
  return createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}
