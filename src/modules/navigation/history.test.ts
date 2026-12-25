import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyNavigationTransition,
  formatRoutePath,
  getFallbackRoute,
  getRouteLabel,
  resolveBackTarget,
} from './history';

test('formatRoutePath appends search query cleanly', () => {
  assert.equal(formatRoutePath('/explore', '?q=hampi'), '/explore?q=hampi');
  assert.equal(formatRoutePath('/', ''), '/');
});

test('getRouteLabel maps static routes and destination slugs', () => {
  assert.equal(getRouteLabel('/'), 'Home');
  assert.equal(getRouteLabel('/dashboard'), 'Dashboard');
  assert.equal(getRouteLabel('/explore?state=Goa'), 'Explore');
  assert.equal(getRouteLabel('/destinations/taj-mahal'), 'Taj Mahal');
  assert.equal(getRouteLabel('/destinations/golden-temple-harmandir-sahib'), 'Golden Temple Harmandir Sahib');
  assert.equal(getRouteLabel('/unknown-page'), 'Previous page');
});

test('getFallbackRoute returns null on Home and sensible fallbacks on sub-pages', () => {
  assert.equal(getFallbackRoute('/'), null);
  assert.equal(getFallbackRoute('/explore'), '/');
  assert.equal(getFallbackRoute('/dashboard'), '/');
  assert.equal(getFallbackRoute('/destinations/charminar'), '/explore');
});

test('applyNavigationTransition tracks PUSH, POP, and REPLACE while keeping keys aligned', () => {
  let stack = applyNavigationTransition([], 'PUSH', { key: 'k1', path: '/dashboard' });
  stack = applyNavigationTransition(stack, 'PUSH', { key: 'k2', path: '/' });
  // Duplicate click on active route keeps browser key aligned
  stack = applyNavigationTransition(stack, 'PUSH', { key: 'k2b', path: '/' });
  assert.equal(stack.length, 3);

  // Back skips the duplicate Home push and computes delta -2 to Dashboard
  assert.deepEqual(resolveBackTarget(stack, '/'), {
    canGoBack: true,
    useHistoryPop: true,
    delta: -2,
    path: '/dashboard',
    label: 'Dashboard',
  });

  // POP to k1 unwinds stack down to Dashboard
  stack = applyNavigationTransition(stack, 'POP', { key: 'k1', path: '/dashboard' });
  assert.equal(stack.length, 1);
  assert.equal(stack[0].path, '/dashboard');

  // REPLACE updates top entry in place
  stack = applyNavigationTransition(stack, 'REPLACE', { key: 'k1r', path: '/map' });
  assert.equal(stack.length, 1);
  assert.equal(stack[0].path, '/map');
});

test('resolveBackTarget handles Home with no history, duplicate Home, and direct sub-page load', () => {
  const onlyHome = [{ key: 'k1', path: '/' }];
  assert.deepEqual(resolveBackTarget(onlyHome, '/'), {
    canGoBack: false,
    useHistoryPop: false,
    delta: 0,
    path: null,
    label: null,
  });

  const duplicateHome = [
    { key: 'k1', path: '/' },
    { key: 'k2', path: '/' },
  ];
  assert.deepEqual(resolveBackTarget(duplicateHome, '/'), {
    canGoBack: false,
    useHistoryPop: false,
    delta: 0,
    path: null,
    label: null,
  });

  const dashboardToHome = [
    { key: 'k1', path: '/dashboard' },
    { key: 'k2', path: '/' },
  ];
  assert.deepEqual(resolveBackTarget(dashboardToHome, '/'), {
    canGoBack: true,
    useHistoryPop: true,
    delta: -1,
    path: '/dashboard',
    label: 'Dashboard',
  });

  const directExplore = [{ key: 'k1', path: '/explore' }];
  assert.deepEqual(resolveBackTarget(directExplore, '/explore'), {
    canGoBack: true,
    useHistoryPop: false,
    delta: 0,
    path: '/',
    label: 'Home',
  });

  const directDetail = [{ key: 'k1', path: '/destinations/charminar' }];
  assert.deepEqual(resolveBackTarget(directDetail, '/destinations/charminar'), {
    canGoBack: true,
    useHistoryPop: false,
    delta: 0,
    path: '/explore',
    label: 'Explore',
  });
});
