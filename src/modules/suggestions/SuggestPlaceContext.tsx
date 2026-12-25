import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import { SuggestPlaceModal } from './SuggestPlaceModal';

interface SuggestPlaceOpenOptions {
  prefillName?: string;
}

interface SuggestPlaceContextValue {
  openSuggestPlace: (options?: SuggestPlaceOpenOptions) => void;
  closeSuggestPlace: () => void;
}

const SuggestPlaceContext = createContext<SuggestPlaceContextValue | null>(null);

export function SuggestPlaceProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [prefillName, setPrefillName] = useState('');

  const openSuggestPlace = useCallback((options?: SuggestPlaceOpenOptions) => {
    setPrefillName(options?.prefillName?.trim() ?? '');
    setOpen(true);
  }, []);

  const closeSuggestPlace = useCallback(() => {
    setOpen(false);
  }, []);

  return (
    <SuggestPlaceContext.Provider value={{ openSuggestPlace, closeSuggestPlace }}>
      {children}
      <SuggestPlaceModal
        open={open}
        initialPlaceName={prefillName}
        onClose={closeSuggestPlace}
      />
    </SuggestPlaceContext.Provider>
  );
}

export function useSuggestPlace(): SuggestPlaceContextValue {
  const ctx = useContext(SuggestPlaceContext);
  if (!ctx) {
    throw new Error('useSuggestPlace must be used inside SuggestPlaceProvider.');
  }
  return ctx;
}
