import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import {
  applyNavigationTransition,
  formatRoutePath,
  resolveBackTarget,
  type BackTarget,
  type HistoryEntry,
} from './history';

interface NavigationHistoryContextValue {
  backTarget: BackTarget;
  canGoBack: boolean;
  goBack: () => void;
}

const NavigationHistoryContext = createContext<NavigationHistoryContextValue | null>(null);

export function NavigationHistoryProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();

  const currentPath = formatRoutePath(location.pathname, location.search);
  const currentKey = location.key || 'default';

  const [stack, setStack] = useState<HistoryEntry[]>(() => [
    { key: currentKey, path: currentPath },
  ]);

  useEffect(() => {
    setStack((prev) =>
      applyNavigationTransition(prev, navigationType, {
        key: currentKey,
        path: currentPath,
      }),
    );
  }, [currentKey, currentPath, navigationType]);

  const backTarget = useMemo(
    () => resolveBackTarget(stack, location.pathname),
    [stack, location.pathname],
  );

  const goBack = useCallback(() => {
    if (!backTarget.canGoBack) return;
    if (backTarget.useHistoryPop && backTarget.delta < 0) {
      navigate(backTarget.delta);
      return;
    }
    if (backTarget.path) {
      navigate(backTarget.path, { replace: true });
    }
  }, [backTarget, navigate]);

  const value = useMemo<NavigationHistoryContextValue>(
    () => ({
      backTarget,
      canGoBack: backTarget.canGoBack,
      goBack,
    }),
    [backTarget, goBack],
  );

  return (
    <NavigationHistoryContext.Provider value={value}>
      {children}
    </NavigationHistoryContext.Provider>
  );
}

export function useNavigationHistory(): NavigationHistoryContextValue {
  const ctx = useContext(NavigationHistoryContext);
  if (!ctx) {
    throw new Error('useNavigationHistory must be used within NavigationHistoryProvider');
  }
  return ctx;
}
