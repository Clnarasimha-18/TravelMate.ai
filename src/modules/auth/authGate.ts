export type AuthModalMode = 'login' | 'signup';

export function sanitizeRedirectPath(input: string | null | undefined): string {
  if (!input || typeof input !== 'string') return '/dashboard';
  const trimmed = input.trim();
  // Only allow single-leading-slash relative paths to avoid open redirects.
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/dashboard';
  }
  if (trimmed === '/' || trimmed.startsWith('/?')) {
    return '/dashboard';
  }
  return trimmed;
}

export function validateLoginForm(fields: { email: string; password: string }): string | null {
  const email = fields.email.trim();
  if (!email) return 'Please enter your email address.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return 'Please enter a valid email address.';
  }
  if (!fields.password) return 'Please enter your password.';
  return null;
}

export function validateSignUpForm(fields: {
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
}): string | null {
  const name = fields.name.trim();
  if (name.length < 2) return 'Please enter your full name (at least 2 characters).';
  const emailError = validateLoginForm({ email: fields.email, password: fields.password });
  if (emailError) return emailError;
  if (fields.password.length < 6) {
    return 'Password must be at least 6 characters long.';
  }
  if (fields.password !== fields.confirmPassword) {
    return 'Passwords do not match.';
  }
  return null;
}

export function mapFirebaseAuthError(code: string, fallbackMessage?: string): string {
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please log in instead.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing login.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet for this project. You can continue with Google Sign-In.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your connection and try again.';
    case 'auth/unauthorized-domain':
      return 'This website domain is not authorized for Google Sign-In yet in Firebase Console (Authentication → Settings → Authorized domains).';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with this email using Email/Password. Please log in with your password instead.';
    case 'auth/internal-error':
      return 'Google Sign-In encountered a temporary error. Please allow popups or try again.';
    default:
      return fallbackMessage || 'Unable to complete authentication right now.';
  }
}
