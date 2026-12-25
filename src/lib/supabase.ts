import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { auth } from './firebase';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL ?? '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseAnonKey.includes('PASTE_YOUR') &&
    !supabaseAnonKey.includes('your-publishable-or-anon-key'),
);

/**
 * Supabase Postgres client configured with Firebase Auth Third-Party Auth.
 * Every database request automatically attaches the current Firebase ID token
 * so Postgres Row Level Security (RLS) evaluates `auth.jwt() ->> 'sub'`.
 */
export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseAnonKey, {
      accessToken: async () => {
        try {
          return (await auth.currentUser?.getIdToken()) ?? null;
        } catch {
          return null;
        }
      },
    })
  : null;

export function getSupabaseClient(): SupabaseClient {
  if (!supabase) {
    throw new Error(
      'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your environment.',
    );
  }
  return supabase;
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function reportSupabaseError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): string {
  const errObj = error as { message?: string; code?: string } | null;
  const rawMessage = errObj?.message ?? (error instanceof Error ? error.message : String(error));
  const code = errObj?.code ?? '';

  console.error(
    'Supabase Error:',
    JSON.stringify({
      error: rawMessage,
      code,
      operationType,
      path,
      userId: auth.currentUser?.uid ?? null,
    }),
  );

  if (
    code === '42501' ||
    rawMessage.toLowerCase().includes('row-level security') ||
    rawMessage.toLowerCase().includes('permission denied')
  ) {
    return auth.currentUser && !auth.currentUser.emailVerified
      ? 'Please verify your email address before saving changes.'
      : 'You do not have permission to perform this action.';
  }
  if (code === 'PGRST116') {
    return 'The requested record could not be found.';
  }
  if (code === 'PGRST205' || rawMessage.toLowerCase().includes('schema cache')) {
    return 'Database tables are not set up yet. Run supabase/schema.sql in your Supabase SQL Editor.';
  }
  if (code === '23505') {
    return 'A record with this identifier already exists.';
  }
  if (code === '23514' || code === '22P02') {
    return 'Some fields did not pass database validation. Please check your input.';
  }
  if (rawMessage.toLowerCase().includes('failed to fetch') || rawMessage.toLowerCase().includes('network')) {
    return 'Network unavailable. Check your connection and try again.';
  }
  return 'Unable to sync this change right now. Please try again.';
}

let connectionTested = false;

export async function testSupabaseConnection(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) {
    return { ok: false, error: 'Supabase environment variables are missing.' };
  }
  if (connectionTested) {
    return { ok: true };
  }
  connectionTested = true;
  try {
    const { error } = await supabase.from('destinations').select('id').limit(1);
    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
