import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mapFirebaseAuthError,
  sanitizeRedirectPath,
  validateLoginForm,
  validateSignUpForm,
} from './authGate';

test('sanitizeRedirectPath blocks external/open redirects and preserves internal paths', () => {
  assert.equal(sanitizeRedirectPath('/explore?region=South'), '/explore?region=South');
  assert.equal(sanitizeRedirectPath('/journey'), '/journey');
  assert.equal(sanitizeRedirectPath('https://evil.example'), '/dashboard');
  assert.equal(sanitizeRedirectPath('//evil.example/path'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/\\evil.example'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/'), '/dashboard');
  assert.equal(sanitizeRedirectPath(''), '/dashboard');
  assert.equal(sanitizeRedirectPath(null), '/dashboard');
});

test('validateLoginForm enforces email format and password presence', () => {
  assert.match(validateLoginForm({ email: '', password: 'secret' }) ?? '', /email/i);
  assert.match(validateLoginForm({ email: 'not-an-email', password: 'secret' }) ?? '', /valid email/i);
  assert.match(validateLoginForm({ email: 'user@example.com', password: '' }) ?? '', /password/i);
  assert.equal(validateLoginForm({ email: 'user@example.com', password: 'secret' }), null);
});

test('validateSignUpForm checks name, password length, and confirmation match', () => {
  assert.match(
    validateSignUpForm({ name: 'A', email: 'u@e.com', password: 'password', confirmPassword: 'password' }) ?? '',
    /name/i,
  );
  assert.match(
    validateSignUpForm({ name: 'Ananya', email: 'u@e.com', password: '123', confirmPassword: '123' }) ?? '',
    /6 characters/i,
  );
  assert.match(
    validateSignUpForm({ name: 'Ananya', email: 'u@e.com', password: 'password1', confirmPassword: 'password2' }) ?? '',
    /do not match/i,
  );
  assert.equal(
    validateSignUpForm({ name: 'Ananya', email: 'u@e.com', password: 'password1', confirmPassword: 'password1' }),
    null,
  );
});

test('mapFirebaseAuthError returns readable messages for common auth errors', () => {
  assert.match(mapFirebaseAuthError('auth/invalid-credential'), /Incorrect email or password/i);
  assert.match(mapFirebaseAuthError('auth/email-already-in-use'), /already exists/i);
  assert.match(mapFirebaseAuthError('auth/operation-not-allowed'), /Google Sign-In/i);
  assert.equal(mapFirebaseAuthError('auth/unknown', 'Custom fallback'), 'Custom fallback');
});
