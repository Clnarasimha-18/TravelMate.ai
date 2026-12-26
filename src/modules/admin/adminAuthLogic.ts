export interface FirebaseTokenPayload {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
  admin?: boolean;
}

export interface AdminAllowlistConfig {
  emails: string[];
  uids: string[];
}

export type AdminVerificationMethod = 'custom-claim' | 'uid-allowlist' | 'email-allowlist';

export interface AdminAuthDecision {
  ok: boolean;
  status: 200 | 401 | 403;
  uid?: string;
  email?: string;
  method?: AdminVerificationMethod;
  reason: string;
}

export const DEFAULT_OWNER_EMAIL = 'clnarasimha08@gmail.com';

export function parseAllowlist(raw: string | undefined, lowercase = false): string[] {
  if (!raw || typeof raw !== 'string') return [];
  const items = raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const normalized = lowercase ? items.map((s) => s.toLowerCase()) : items;
  return Array.from(new Set(normalized));
}

export function buildAdminAllowlist(env: {
  ADMIN_OWNER_EMAILS?: string;
  ADMIN_OWNER_UIDS?: string;
}): AdminAllowlistConfig {
  const configuredEmails = parseAllowlist(env.ADMIN_OWNER_EMAILS, true);
  return {
    emails: configuredEmails.length > 0 ? configuredEmails : [DEFAULT_OWNER_EMAIL],
    uids: parseAllowlist(env.ADMIN_OWNER_UIDS, false),
  };
}

/**
 * Pure server-side claim evaluator called ONLY after RS256 signature verification
 * against Google's official Firebase x509 certificates.
 */
export function evaluateAdminClaims(
  payload: FirebaseTokenPayload,
  firebaseProjectId: string,
  allowlist: AdminAllowlistConfig,
  nowSec = Math.floor(Date.now() / 1000),
): AdminAuthDecision {
  if (!firebaseProjectId) {
    return { ok: false, status: 401, reason: 'Server auth configuration missing.' };
  }
  if (payload.aud !== firebaseProjectId) {
    return { ok: false, status: 401, reason: 'Invalid token audience.' };
  }
  if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) {
    return { ok: false, status: 401, reason: 'Invalid token issuer.' };
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    return { ok: false, status: 401, reason: 'Session token has expired. Please sign in again.' };
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 60) {
    return { ok: false, status: 401, reason: 'Invalid token issue timestamp.' };
  }

  const uid = typeof payload.sub === 'string' && payload.sub.trim() ? payload.sub.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';

  if (!uid) {
    return { ok: false, status: 401, reason: 'Token subject (uid) missing.' };
  }
  if (payload.email_verified !== true) {
    return {
      ok: false,
      status: 403,
      uid,
      email,
      reason: 'A verified email address is required for administrator access.',
    };
  }

  if (payload.admin === true) {
    return {
      ok: true,
      status: 200,
      uid,
      email,
      method: 'custom-claim',
      reason: 'Authorized via verified Firebase admin custom claim.',
    };
  }

  if (allowlist.uids.includes(uid)) {
    return {
      ok: true,
      status: 200,
      uid,
      email,
      method: 'uid-allowlist',
      reason: 'Authorized via server-side owner UID allowlist.',
    };
  }

  if (email && allowlist.emails.includes(email)) {
    return {
      ok: true,
      status: 200,
      uid,
      email,
      method: 'email-allowlist',
      reason: 'Authorized via server-side owner email allowlist.',
    };
  }

  return {
    ok: false,
    status: 403,
    uid,
    email,
    reason: 'Access denied. Only the authorized website owner may access admin resources.',
  };
}

/**
 * Ensures client-supplied profile payloads cannot escalate privileges.
 */
export function resolveSafeProfileRole(isServerVerifiedAdmin: boolean): 'user' | 'admin' {
  return isServerVerifiedAdmin ? 'admin' : 'user';
}
