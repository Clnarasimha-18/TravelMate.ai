export interface HistoryEntry {
  key: string;
  path: string;
}

export type RouterNavAction = 'PUSH' | 'REPLACE' | 'POP';

const MAX_HISTORY_ENTRIES = 50;

export const STATIC_ROUTE_LABELS: Record<string, string> = {
  '/': 'Home',
  '/dashboard': 'Dashboard',
  '/explore': 'Explore',
  '/planner': 'AI Planner',
  '/journey': 'Plan Journey',
  '/map': 'Map',
  '/admin': 'Admin',
};

/**
 * Formats a full route path (pathname + optional search string).
 */
export function formatRoutePath(pathname: string, search = ''): string {
  const normalizedPath = pathname || '/';
  return `${normalizedPath}${search}`;
}

/**
 * Derives a short human-readable label for a route path so Back controls can
 * describe where the user will return to (e.g. "Back to Dashboard").
 */
export function getRouteLabel(routePath: string): string {
  const pathname = routePath.split('?')[0].split('#')[0] || '/';
  const direct = STATIC_ROUTE_LABELS[pathname];
  if (direct) return direct;

  if (pathname.startsWith('/destinations/')) {
    const rawSlug = pathname.slice('/destinations/'.length);
    if (rawSlug) {
      const decoded = decodeURIComponent(rawSlug);
      return decoded
        .split('-')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
    }
    return 'Destination';
  }

  return 'Previous page';
}

/**
 * Computes a sensible fallback route when there is no in-app previous entry
 * (for example, when a user refreshes or lands directly on a sub-page).
 * Returns null on Home because there is nowhere earlier to go.
 */
export function getFallbackRoute(pathname: string): string | null {
  const clean = pathname.split('?')[0].split('#')[0] || '/';
  if (clean === '/') return null;
  if (clean.startsWith('/destinations/')) return '/explore';
  return '/';
}

/**
 * Pure reducer updating the tracked in-app history stack in sync with
 * React Router navigation actions (PUSH, REPLACE, POP).
 * Keeps every browser history key aligned so negative deltas passed to
 * `navigate(delta)` always land on the expected page.
 */
export function applyNavigationTransition(
  stack: HistoryEntry[],
  action: RouterNavAction,
  entry: HistoryEntry,
): HistoryEntry[] {
  if (stack.length === 0) {
    return [entry];
  }

  const current = stack[stack.length - 1];

  if (action === 'REPLACE') {
    const next = stack.slice(0, -1);
    next.push(entry);
    return next;
  }

  if (action === 'POP') {
    for (let i = stack.length - 1; i >= 0; i -= 1) {
      if (stack[i].key === entry.key) {
        return stack.slice(0, i + 1);
      }
    }
    if (current.key === entry.key && current.path === entry.path) {
      return stack;
    }
    return [...stack, entry].slice(-MAX_HISTORY_ENTRIES);
  }

  // PUSH action: keep key aligned with browser history.
  if (current.key === entry.key && current.path === entry.path) {
    return stack;
  }

  return [...stack, entry].slice(-MAX_HISTORY_ENTRIES);
}

export interface BackTarget {
  canGoBack: boolean;
  /** True when clicking Back should pop real browser/router history entries via `delta`. */
  useHistoryPop: boolean;
  /** Negative history offset for `navigate(delta)` when `useHistoryPop` is true. */
  delta: number;
  path: string | null;
  label: string | null;
}

/**
 * Resolves what the Back button should do from the current stack and pathname.
 * Skips consecutive duplicate entries pointing to the current path so a single
 * click on Back always moves the user to a different page.
 */
export function resolveBackTarget(stack: HistoryEntry[], currentPathname: string): BackTarget {
  if (stack.length > 1) {
    const currentPath = stack[stack.length - 1].path;
    for (let i = stack.length - 2; i >= 0; i -= 1) {
      if (stack[i].path !== currentPath) {
        const previous = stack[i];
        return {
          canGoBack: true,
          useHistoryPop: true,
          delta: i - (stack.length - 1),
          path: previous.path,
          label: getRouteLabel(previous.path),
        };
      }
    }
  }

  const fallback = getFallbackRoute(currentPathname);
  if (fallback) {
    return {
      canGoBack: true,
      useHistoryPop: false,
      delta: 0,
      path: fallback,
      label: getRouteLabel(fallback),
    };
  }

  return {
    canGoBack: false,
    useHistoryPop: false,
    delta: 0,
    path: null,
    label: null,
  };
}
