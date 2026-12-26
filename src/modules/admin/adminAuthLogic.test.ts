import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdminAllowlist,
  DEFAULT_OWNER_EMAIL,
  evaluateAdminClaims,
  parseAllowlist,
  resolveSafeProfileRole,
} from './adminAuthLogic.ts';

const PROJECT_ID = 'spiritual-haiku-xtpdm';
const NOW = 1_800_000_000;
const BASE_ALLOWLIST = buildAdminAllowlist({});

function basePayload(overrides: Record<string, unknown> = {}) {
  return {
    aud: PROJECT_ID,
    iss: `https://securetoken.google.com/${PROJECT_ID}`,
    sub: 'uid-owner-123',
    iat: NOW - 60,
    exp: NOW + 3600,
    email: DEFAULT_OWNER_EMAIL,
    email_verified: true,
    ...overrides,
  };
}

test('Scenario 1: verified website owner passes server-side allowlist check', () => {
  const decision = evaluateAdminClaims(basePayload(), PROJECT_ID, BASE_ALLOWLIST, NOW);
  assert.equal(decision.ok, true);
  assert.equal(decision.status, 200);
  assert.equal(decision.method, 'email-allowlist');
  assert.equal(decision.uid, 'uid-owner-123');
});

test('Scenario 1b: verified Firebase admin custom claim passes', () => {
  const decision = evaluateAdminClaims(
    basePayload({ email: 'delegated-owner@example.com', admin: true }),
    PROJECT_ID,
    BASE_ALLOWLIST,
    NOW,
  );
  assert.equal(decision.ok, true);
  assert.equal(decision.status, 200);
  assert.equal(decision.method, 'custom-claim');
});

test('Scenario 1c: verified owner UID allowlist passes via server config', () => {
  const custom = buildAdminAllowlist({
    ADMIN_OWNER_EMAILS: 'other@example.com',
    ADMIN_OWNER_UIDS: 'uid-special-99',
  });
  const decision = evaluateAdminClaims(
    basePayload({ sub: 'uid-special-99', email: 'someone@example.com' }),
    PROJECT_ID,
    custom,
    NOW,
  );
  assert.equal(decision.ok, true);
  assert.equal(decision.method, 'uid-allowlist');
});

test('Scenario 2: normal verified user is denied with 403', () => {
  const decision = evaluateAdminClaims(
    basePayload({ sub: 'uid-normal-456', email: 'traveller@gmail.com' }),
    PROJECT_ID,
    BASE_ALLOWLIST,
    NOW,
  );
  assert.equal(decision.ok, false);
  assert.equal(decision.status, 403);
  assert.equal(resolveSafeProfileRole(decision.ok), 'user');
});

test('Scenario 3: unverified owner email spoof is denied with 403', () => {
  const decision = evaluateAdminClaims(
    basePayload({ email_verified: false }),
    PROJECT_ID,
    BASE_ALLOWLIST,
    NOW,
  );
  assert.equal(decision.ok, false);
  assert.equal(decision.status, 403);
});

test('Scenario 3b: unverified account with custom claim admin=true is still denied with 403', () => {
  const decision = evaluateAdminClaims(
    basePayload({ email: 'attacker@gmail.com', email_verified: false, admin: true }),
    PROJECT_ID,
    BASE_ALLOWLIST,
    NOW,
  );
  assert.equal(decision.ok, false);
  assert.equal(decision.status, 403);
});

test('Scenario 5: non-admin profile role cannot escalate client-side', () => {
  assert.equal(resolveSafeProfileRole(false), 'user');
  assert.equal(resolveSafeProfileRole(true), 'admin');
});

test('Scenario 6: missing subject, wrong audience, or wrong issuer is denied with 401', () => {
  assert.equal(
    evaluateAdminClaims(basePayload({ sub: '' }), PROJECT_ID, BASE_ALLOWLIST, NOW).status,
    401,
  );
  assert.equal(
    evaluateAdminClaims(basePayload({ aud: 'other-project' }), PROJECT_ID, BASE_ALLOWLIST, NOW).status,
    401,
  );
  assert.equal(
    evaluateAdminClaims(
      basePayload({ iss: 'https://securetoken.google.com/other-project' }),
      PROJECT_ID,
      BASE_ALLOWLIST,
      NOW,
    ).status,
    401,
  );
});

test('Scenario 8: expired or future-issued token is denied with 401', () => {
  const expired = evaluateAdminClaims(
    basePayload({ exp: NOW - 1 }),
    PROJECT_ID,
    BASE_ALLOWLIST,
    NOW,
  );
  assert.equal(expired.ok, false);
  assert.equal(expired.status, 401);

  const futureIssued = evaluateAdminClaims(
    basePayload({ iat: NOW + 120 }),
    PROJECT_ID,
    BASE_ALLOWLIST,
    NOW,
  );
  assert.equal(futureIssued.ok, false);
  assert.equal(futureIssued.status, 401);
});

test('parseAllowlist trims, deduplicates, and normalizes case', () => {
  assert.deepEqual(
    parseAllowlist(' A@B.com , a@b.com ,  c@d.com ', true),
    ['a@b.com', 'c@d.com'],
  );
  assert.deepEqual(parseAllowlist('', true), []);
});
