import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  CalendarRange,
  Check,
  Copy,
  Download,
  Loader2,
  MapPin,
  MessageSquare,
  RotateCcw,
  Route,
  Search,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAppState } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import {
  extractFieldErrors,
  getLocalCurrentMonthIso,
  getLocalTodayIso,
  plannerFormSchema,
} from '../destinations/validation';
import {
  generateItineraryApi,
  modifyItineraryApi,
  sendChatMessageApi,
} from './plannerService';
import {
  buildDestinationGroundingNote,
  buildRelevantCatalogContext,
  findMentionedDestinations,
  formatItineraryPlainText,
  matchItineraryDestinationIds,
} from './plannerLogic';
import { exportItineraryPdf } from './itineraryPdf';
import { SafeMarkdownText } from '../../components/ui/SafeMarkdownText';
import type { ChatMessage, GeneratedItinerary } from '../../types/domain';

const INTEREST_OPTIONS = [
  'Temples & Heritage',
  'Beaches & Coast',
  'Nature & Hills',
  'Waterfalls',
  'Local Food',
  'Photography',
  'Family Friendly',
  'Hidden Gems',
];

const STARTER_QUESTIONS = [
  'Plan a 3-day trip from Hyderabad.',
  'Show famous places in Andhra Pradesh.',
  'Find budget-friendly hidden gems in India.',
  'Suggest beaches for a family trip.',
  'Create a 5-day journey across South India.',
];

const QUICK_MODIFY_PROMPTS = [
  'Make the pace slower and more relaxed',
  'Add a hidden gem nearby',
  'Make suggestions more budget-friendly',
  'Include authentic local food stops',
];

const CHAT_STORAGE_KEY = 'travelmate_ai_chat_history_v1';
const ITINERARY_STORAGE_KEY = 'travelmate_ai_last_itinerary_v1';

const WELCOME_MESSAGE: ChatMessage = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Hello! I am TravelMate AI. Ask me about destinations across India, nearby sightseeing combinations, seasonal travel advice, budget ideas, or multi-day itineraries.',
  timestamp: new Date().toISOString(),
};

function loadSavedMessages(): ChatMessage[] {
  try {
    const raw = window.sessionStorage.getItem(CHAT_STORAGE_KEY);
    if (!raw) return [WELCOME_MESSAGE];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed as ChatMessage[];
    }
    return [WELCOME_MESSAGE];
  } catch {
    return [WELCOME_MESSAGE];
  }
}

function loadSavedItinerary(): GeneratedItinerary | null {
  try {
    const raw = window.sessionStorage.getItem(ITINERARY_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as GeneratedItinerary;
  } catch {
    return null;
  }
}

export function AiPlannerPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { destinations, addTrip, profile, preferences } = useAppState();
  const { t, td, aiLanguageLabel, formatNumber } = useLanguage();

  const initialTab = searchParams.get('tab') === 'assistant' ? 'assistant' : 'planner';
  const [activeTab, setActiveTab] = useState<'planner' | 'assistant'>(initialTab);

  // Planner form state
  const [startingLocation, setStartingLocation] = useState(profile.homeCity || 'Hyderabad');
  const [destination, setDestination] = useState(searchParams.get('destination') ?? 'Tirumala Temple');
  const [destDropdownOpen, setDestDropdownOpen] = useState(false);
  const [destOsmResults, setDestOsmResults] = useState<Array<{ placeName: string; city: string; state: string; country: string }>>([]);
  const [destSearching, setDestSearching] = useState(false);
  const destSearchWrapRef = useRef<HTMLDivElement>(null);
  const [travelDateMode, setTravelDateMode] = useState<'month' | 'date'>('month');
  const [travelDate, setTravelDate] = useState('');

  const minDate = getLocalTodayIso();
  const minMonth = getLocalCurrentMonthIso();
  const upcomingMonths = (() => {
    const base = new Date();
    base.setDate(1);
    const items: Array<{ value: string; label: string }> = [];
    for (let i = 0; i < 6; i += 1) {
      const d = new Date(base.getFullYear(), base.getMonth() + i, 1);
      const val = getLocalCurrentMonthIso(d);
      const label = d.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      items.push({ value: val, label });
    }
    return items;
  })();

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (destSearchWrapRef.current && !destSearchWrapRef.current.contains(e.target as Node)) {
        setDestDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    const q = destination.trim();
    if (!destDropdownOpen || q.length < 2) {
      setDestOsmResults([]);
      setDestSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setDestSearching(true);
      fetch(`/api/place-search?q=${encodeURIComponent(q)}&indiaOnly=0`)
        .then(async (r) => {
          if (!r.ok) return [];
          const data = (await r.json()) as {
            results?: Array<{ placeName: string; city: string; state: string; country: string }>;
          };
          return Array.isArray(data.results) ? data.results : [];
        })
        .then((list) => {
          if (!cancelled) setDestOsmResults(list.slice(0, 5));
        })
        .catch(() => {
          if (!cancelled) setDestOsmResults([]);
        })
        .finally(() => {
          if (!cancelled) setDestSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [destination, destDropdownOpen]);

  const matchingCatalogDests = (() => {
    const q = destination.trim().toLowerCase();
    if (!q) return destinations.slice(0, 8);
    return destinations
      .filter(
        (d) =>
          d.name.toLowerCase().includes(q) ||
          d.city.toLowerCase().includes(q) ||
          d.state.toLowerCase().includes(q),
      )
      .slice(0, 6);
  })();
  const [days, setDays] = useState('3');
  const [travellers, setTravellers] = useState('2');
  const [budgetLevel, setBudgetLevel] = useState<'Budget' | 'Moderate' | 'Comfort' | 'Luxury'>(
    preferences.budgetLevel || 'Moderate',
  );
  const [interests, setInterests] = useState<string[]>(['Temples & Heritage', 'Local Food']);
  const [preferencesNote, setPreferencesNote] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const hydratedProfileRef = useRef(false);
  useEffect(() => {
    if (hydratedProfileRef.current) return;
    if (profile.homeCity && profile.homeCity !== 'Hyderabad') {
      setStartingLocation(profile.homeCity);
    }
    if (preferences.budgetLevel) {
      setBudgetLevel(preferences.budgetLevel);
    }
    hydratedProfileRef.current = true;
  }, [profile.homeCity, preferences.budgetLevel]);

  const [generating, setGenerating] = useState(false);
  const [plannerError, setPlannerError] = useState('');
  const [itinerary, setItinerary] = useState<GeneratedItinerary | null>(() => loadSavedItinerary());
  const [modifyPrompt, setModifyPrompt] = useState('');
  const [modifying, setModifying] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [copiedItinerary, setCopiedItinerary] = useState(false);

  // Assistant chat state
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadSavedMessages());
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-20)));
    } catch {
      // ignore storage issues
    }
  }, [messages]);

  useEffect(() => {
    try {
      if (itinerary) {
        window.sessionStorage.setItem(ITINERARY_STORAGE_KEY, JSON.stringify(itinerary));
      } else {
        window.sessionStorage.removeItem(ITINERARY_STORAGE_KEY);
      }
    } catch {
      // ignore storage issues
    }
  }, [itinerary]);

  useEffect(() => {
    const paramTab = searchParams.get('tab');
    if (paramTab === 'assistant' && activeTab !== 'assistant') {
      setActiveTab('assistant');
    } else if (paramTab === 'planner' && activeTab !== 'planner') {
      setActiveTab('planner');
    }
  }, [searchParams, activeTab]);

  const switchTab = (next: 'planner' | 'assistant') => {
    setActiveTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'assistant') nextParams.set('tab', 'assistant');
    else nextParams.delete('tab');
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    if (activeTab === 'assistant') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages, chatLoading, activeTab]);

  const toggleInterest = (label: string) => {
    setInterests((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label],
    );
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setPlannerError('');
    setSavedNotice(false);
    setCopiedItinerary(false);

    const parsed = plannerFormSchema.safeParse({
      startingLocation,
      destination,
      days,
      travellers,
      budgetLevel,
      travelDate,
      preferences: preferencesNote,
      interests,
    });

    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      return;
    }

    setFieldErrors({});
    setGenerating(true);
    try {
      const groundingNote = buildDestinationGroundingNote(parsed.data.destination, destinations);
      const result = await generateItineraryApi({
        ...parsed.data,
        ...(groundingNote ? { groundingNote } : {}),
        language: aiLanguageLabel,
      });
      setItinerary(result);
    } catch (err) {
      setPlannerError(
        err instanceof Error ? err.message : 'Unable to generate itinerary right now.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const applyModify = async (instruction: string) => {
    const trimmed = instruction.trim();
    if (!itinerary || !trimmed || modifying) return;
    setPlannerError('');
    setModifying(true);
    try {
      const updated = await modifyItineraryApi(itinerary, trimmed, aiLanguageLabel);
      setItinerary(updated);
      setModifyPrompt('');
      setSavedNotice(false);
      setCopiedItinerary(false);
    } catch (err) {
      setPlannerError(
        err instanceof Error ? err.message : 'Unable to modify itinerary right now.',
      );
    } finally {
      setModifying(false);
    }
  };

  const handleModify = async (e: FormEvent) => {
    e.preventDefault();
    await applyModify(modifyPrompt);
  };

  const handleSaveTrip = () => {
    if (!itinerary) return;
    const matchedIds = matchItineraryDestinationIds(itinerary, destinations, 6);
    addTrip({
      id: `trip-${Date.now()}`,
      title: itinerary.title,
      destinationIds: matchedIds,
      travellers: itinerary.travellers,
      budgetLevel: itinerary.budgetLevel as 'Budget' | 'Moderate' | 'Comfort' | 'Luxury',
      status: 'Upcoming',
      startDate: travelDate || undefined,
      notes: itinerary.estimatedBudgetSummary,
      itinerary,
      createdAt: new Date().toISOString(),
    });
    setSavedNotice(true);
  };

  const handleCopyItinerary = async () => {
    if (!itinerary) return;
    try {
      await navigator.clipboard.writeText(formatItineraryPlainText(itinerary));
      setCopiedItinerary(true);
      window.setTimeout(() => setCopiedItinerary(false), 2500);
    } catch {
      setCopiedItinerary(false);
    }
  };

  const handleCopyMessage = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(id);
      window.setTimeout(() => setCopiedMessageId(null), 2000);
    } catch {
      setCopiedMessageId(null);
    }
  };

  const handleClearChat = () => {
    setMessages([{ ...WELCOME_MESSAGE, timestamp: new Date().toISOString() }]);
    setChatError('');
    setChatInput('');
  };

  const sendChat = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatLoading) return;
    setChatError('');

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setChatInput('');
    setChatLoading(true);

    try {
      // Bound catalog context strictly under the backend validation cap while prioritizing matches.
      const catalogContext = buildRelevantCatalogContext(destinations, trimmed, 1400);
      const reply = await sendChatMessageApi(
        nextHistory.slice(-16).map(({ role, content }) => ({ role, content })),
        catalogContext,
        aiLanguageLabel,
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: reply,
          timestamp: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach AI travel assistant.');
    } finally {
      setChatLoading(false);
    }
  };

  const matchedJourneyStopId = itinerary
    ? matchItineraryDestinationIds(itinerary, destinations, 1)[0]
    : undefined;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {t('plannerPageTitle')}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-ink-muted sm:text-base">
            {t('plannerPageSubtitle')}
          </p>
        </div>

        {/* Mode Switcher */}
        <div
          className="inline-flex rounded-lg border border-line/60 bg-surface-muted p-1"
          role="tablist"
          aria-label={td('Planner mode')}
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'planner'}
            onClick={() => switchTab('planner')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === 'planner'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <CalendarRange className="h-4 w-4" />
            <span>{t('tabItineraryBuilder')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'assistant'}
            onClick={() => switchTab('assistant')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === 'assistant'
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>{t('tabAiAssistant')}</span>
          </button>
        </div>
      </div>

      {activeTab === 'planner' ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          {/* Form Column */}
          <form
            onSubmit={handleGenerate}
            className="space-y-5 rounded-xl border border-line bg-surface p-6 lg:col-span-5"
            noValidate
          >
            <h2 className="font-display text-lg font-semibold text-ink">{td('Trip details')}</h2>

            <div>
              <label htmlFor="plan-start" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {td('Starting location')} *
              </label>
              <input
                id="plan-start"
                type="text"
                value={startingLocation}
                onChange={(e) => setStartingLocation(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
                placeholder={td('e.g., Hyderabad')}
              />
              {fieldErrors.startingLocation && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{td(fieldErrors.startingLocation)}</p>
              )}
            </div>

            <div ref={destSearchWrapRef} className="relative">
              <label htmlFor="plan-dest" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {td('Destination')} *
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                <input
                  id="plan-dest"
                  type="text"
                  autoComplete="off"
                  value={destination}
                  onFocus={() => setDestDropdownOpen(true)}
                  onChange={(e) => {
                    setDestination(e.target.value);
                    setDestDropdownOpen(true);
                  }}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted pr-9 pl-9 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
                  placeholder={td('Search destination (e.g., Tirumala, Hampi, Munnar)...')}
                />
                {destSearching && (
                  <Loader2 className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-accent" />
                )}
              </div>

              {destDropdownOpen && (matchingCatalogDests.length > 0 || destOsmResults.length > 0 || destSearching) && (
                <div className="absolute inset-x-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border border-line bg-surface shadow-xl">
                  {matchingCatalogDests.length > 0 && (
                    <>
                      <div className="border-b border-line/60 bg-surface-muted/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                        {td('TravelMate AI Catalog')}
                      </div>
                      {matchingCatalogDests.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => {
                            setDestination(d.name);
                            setDestDropdownOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-surface-muted"
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-ink">
                            <MapPin className="h-3.5 w-3.5 shrink-0 text-accent-text" />
                            <span className="truncate">{d.name}</span>
                          </span>
                          <span className="shrink-0 text-[11px] text-ink-subtle">
                            {d.city}, {d.state}
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                  {destOsmResults.length > 0 && (
                    <>
                      <div className="border-b border-line/60 bg-surface-muted/70 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                        {td('OpenStreetMap live search')}
                      </div>
                      {destOsmResults.map((item, idx) => (
                        <button
                          key={`${item.placeName}-${idx}`}
                          type="button"
                          onClick={() => {
                            setDestination(item.placeName);
                            setDestDropdownOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-2 border-b border-line/50 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-surface-muted"
                        >
                          <span className="truncate font-medium text-ink">{item.placeName}</span>
                          <span className="shrink-0 text-[11px] text-ink-subtle">
                            {[item.city, item.state, item.country].filter(Boolean).join(', ')}
                          </span>
                        </button>
                      ))}
                    </>
                  )}
                  {destSearching && matchingCatalogDests.length === 0 && destOsmResults.length === 0 && (
                    <p className="px-3 py-2 text-xs text-ink-subtle">{td('Searching destinations…')}</p>
                  )}
                </div>
              )}

              {fieldErrors.destination && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{td(fieldErrors.destination)}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label htmlFor="plan-date" className="text-xs font-medium text-ink-muted">
                    {travelDateMode === 'month' ? td('Travel month') : td('Travel date')}
                  </label>
                  <div className="inline-flex rounded-md border border-line bg-surface-muted p-0.5 text-[10px] font-medium">
                    <button
                      type="button"
                      onClick={() => {
                        setTravelDateMode('month');
                        setTravelDate('');
                        setFieldErrors((prev) => ({ ...prev, travelDate: '' }));
                      }}
                      className={`rounded px-2 py-0.5 ${
                        travelDateMode === 'month' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {td('Month')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTravelDateMode('date');
                        setTravelDate('');
                        setFieldErrors((prev) => ({ ...prev, travelDate: '' }));
                      }}
                      className={`rounded px-2 py-0.5 ${
                        travelDateMode === 'date' ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {td('Date')}
                    </button>
                  </div>
                </div>
                <input
                  id="plan-date"
                  type={travelDateMode === 'month' ? 'month' : 'date'}
                  min={travelDateMode === 'month' ? minMonth : minDate}
                  value={travelDate}
                  onChange={(e) => {
                    setTravelDate(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, travelDate: '' }));
                  }}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
                />
                {travelDateMode === 'month' && (
                  <div className="mt-2 flex flex-wrap gap-1.5" aria-label={td('Upcoming months')}>
                    {upcomingMonths.map((m) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => {
                          setTravelDate(m.value);
                          setFieldErrors((prev) => ({ ...prev, travelDate: '' }));
                        }}
                        className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                          travelDate === m.value
                            ? 'border-accent bg-accent text-white'
                            : 'border-line bg-surface-muted text-ink-muted hover:border-accent/60 hover:text-ink'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                )}
                {fieldErrors.travelDate && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{td(fieldErrors.travelDate)}</p>
                )}
              </div>
              <div>
                <label htmlFor="plan-days" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  {td('Duration (days)')} *
                </label>
                <input
                  id="plan-days"
                  type="number"
                  min={1}
                  max={14}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink tabular-nums focus:border-accent focus:bg-surface focus:outline-none"
                />
                {fieldErrors.days && <p className="mt-1 text-xs text-red-600 dark:text-red-400">{td(fieldErrors.days)}</p>}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="plan-travellers" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  {td('Travellers')} *
                </label>
                <input
                  id="plan-travellers"
                  type="number"
                  min={1}
                  max={20}
                  value={travellers}
                  onChange={(e) => setTravellers(e.target.value)}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink tabular-nums focus:border-accent focus:bg-surface focus:outline-none"
                />
                {fieldErrors.travellers && (
                  <p className="mt-1 text-xs text-red-600 dark:text-red-400">{td(fieldErrors.travellers)}</p>
                )}
              </div>
              <div>
                <label htmlFor="plan-budget" className="mb-1.5 block text-xs font-medium text-ink-muted">
                  {td('Budget tier')}
                </label>
                <select
                  id="plan-budget"
                  value={budgetLevel}
                  onChange={(e) =>
                    setBudgetLevel(e.target.value as 'Budget' | 'Moderate' | 'Comfort' | 'Luxury')
                  }
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
                >
                  <option value="Budget">{td('Budget')}</option>
                  <option value="Moderate">{td('Moderate')}</option>
                  <option value="Comfort">{td('Comfort')}</option>
                  <option value="Luxury">{td('Luxury')}</option>
                </select>
              </div>
            </div>

            <div>
              <span className="mb-2 block text-xs font-medium text-ink-muted">{td('Interests')} *</span>
              <div className="flex flex-wrap gap-2">
                {INTEREST_OPTIONS.map((interest) => {
                  const selected = interests.includes(interest);
                  return (
                    <button
                      key={interest}
                      type="button"
                      onClick={() => toggleInterest(interest)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                        selected
                          ? 'border-accent bg-accent text-white'
                          : 'border-line bg-surface-muted text-ink-muted hover:border-accent/50 hover:text-ink'
                      }`}
                    >
                      {td(interest)}
                    </button>
                  );
                })}
              </div>
              {fieldErrors.interests && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{td(fieldErrors.interests)}</p>
              )}
            </div>

            <div>
              <label htmlFor="plan-prefs" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {td('Additional preferences')}
              </label>
              <textarea
                id="plan-prefs"
                rows={3}
                value={preferencesNote}
                onChange={(e) => setPreferencesNote(e.target.value)}
                placeholder={td('e.g., travelling with seniors, vegetarian dining, relaxed mornings...')}
                className="w-full rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={generating}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              <span>{generating ? td('Generating itinerary...') : td('Generate AI Itinerary')}</span>
            </button>

            <p className="text-[11px] leading-relaxed text-ink-subtle">
              {td('AI itineraries provide planning guidance and approximate budget ranges. Confirm exact opening hours, permits, and ticket fees on official portals.')}
            </p>
          </form>

          {/* Output Column */}
          <div className="space-y-6 lg:col-span-7">
            {plannerError && (
              <div
                role="alert"
                className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                {td(plannerError)}
              </div>
            )}

            {!itinerary && !generating && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface px-6 py-20 text-center">
                <CalendarRange className="mb-3 h-8 w-8 text-ink-subtle" />
                <h3 className="font-display text-lg font-semibold text-ink">
                  {td('Ready to build your day-by-day route')}
                </h3>
                <p className="mt-2 max-w-md text-sm leading-relaxed text-ink-muted">
                  {td('Complete the trip form and select Generate AI Itinerary to receive ordered daily stops, approximate budget guidance, nearby additions, and verification notes.')}
                </p>
              </div>
            )}

            {generating && (
              <div className="rounded-xl border border-line bg-surface p-12 text-center">
                <p className="font-display text-base font-semibold text-ink">
                  {td('Drafting your personalised journey…')} ({formatNumber(Number(days) || 0)} {td('days')})
                </p>
                <p className="mt-1 text-sm text-ink-muted">
                  {td(startingLocation)} → {td(destination)}
                </p>
              </div>
            )}

            {itinerary && !generating && (
              <div className="space-y-6 rounded-xl border border-line bg-surface p-6">
                <div className="border-b border-line pb-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-xs text-ink-muted">
                        {itinerary.startingLocation} → {itinerary.destinationName} ·{' '}
                        <span className="tabular-nums">{formatNumber(itinerary.daysCount)} {td('days')}</span> ·{' '}
                        <span className="tabular-nums">{formatNumber(itinerary.travellers)} {td('travellers')}</span> ·{' '}
                        {td(itinerary.budgetLevel)}
                      </div>
                      <h2 className="mt-1 font-display text-2xl font-semibold text-ink">
                        {itinerary.title}
                      </h2>
                      <p className="mt-2 text-sm text-ink-muted">
                        {itinerary.estimatedBudgetSummary}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={handleSaveTrip}
                      className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
                    >
                      {savedNotice ? <Check className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                      <span>{savedNotice ? td('Saved to Trips') : td('Save to Trips')}</span>
                    </button>
                  </div>

                  {/* Secondary Itinerary Actions */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyItinerary}
                      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-muted px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent-text"
                    >
                      {copiedItinerary ? <Check className="h-3.5 w-3.5 text-accent-text" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedItinerary ? t('copied') : td('Copy plan')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => exportItineraryPdf(itinerary)}
                      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-muted px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent-text"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{td('Download PDF')}</span>
                    </button>
                    <Link
                      to={
                        matchedJourneyStopId
                          ? `/journey?add=${encodeURIComponent(matchedJourneyStopId)}`
                          : '/journey'
                      }
                      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-muted px-3 text-xs font-medium text-ink hover:border-accent hover:text-accent-text"
                    >
                      <Route className="h-3.5 w-3.5" />
                      <span>{td('Open in Journey Planner')}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setItinerary(null);
                        setSavedNotice(false);
                        setCopiedItinerary(false);
                      }}
                      className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface px-3 text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{td('Clear')}</span>
                    </button>
                    {savedNotice && (
                      <Link
                        to="/dashboard?tab=trips"
                        className="ml-auto text-xs font-medium text-accent-text hover:underline"
                      >
                        {td('View in Dashboard')} →
                      </Link>
                    )}
                  </div>
                </div>

                {/* Days */}
                <div className="space-y-6">
                  {itinerary.days.map((day) => (
                    <div key={day.day} className="space-y-3">
                      <div>
                        <h3 className="font-display text-lg font-semibold text-ink">
                          {td('Day')} {formatNumber(day.day)}. {day.title}
                        </h3>
                        <p className="text-sm text-ink-muted">{day.summary}</p>
                      </div>
                      <div className="space-y-2.5">
                        {day.items.map((item, idx) => (
                          <div
                            key={`${day.day}-${idx}`}
                            className="rounded-lg border border-line bg-surface-muted p-4"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-subtle">
                              <span className="font-medium text-accent-text">{item.timeOfDay}</span>
                              <span>{item.duration} · {item.estimatedCostNote}</span>
                            </div>
                            <h4 className="mt-1 font-display text-sm font-semibold text-ink">
                              {item.place}
                            </h4>
                            <p className="mt-1 text-sm text-ink-muted">{item.activity}</p>
                            <p className="mt-1.5 text-xs text-ink-subtle">{td('Tip')}: {item.tip}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Nearby & Alternatives */}
                <div className="grid grid-cols-1 gap-4 border-t border-line pt-5 sm:grid-cols-2">
                  <div>
                    <h4 className="text-xs font-semibold text-ink">{td('Nearby additions')}</h4>
                    <ul className="mt-2 space-y-1 text-sm text-ink-muted">
                      {itinerary.nearbySuggestions.map((s) => (
                        <li key={s}>· {s}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-ink">{td('Alternative destinations')}</h4>
                    <ul className="mt-2 space-y-1 text-sm text-ink-muted">
                      {itinerary.alternatives.map((s) => (
                        <li key={s}>· {s}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {/* Travel & Verification Notes */}
                {itinerary.travelNotes && itinerary.travelNotes.length > 0 && (
                  <div className="border-t border-line pt-5">
                    <h4 className="text-xs font-semibold text-ink">{td('Travel & verification notes')}</h4>
                    <ul className="mt-2 space-y-1 text-sm text-ink-muted">
                      {itinerary.travelNotes.map((note) => (
                        <li key={note}>· {note}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Natural Language Modify Box */}
                <div className="space-y-3 border-t border-line pt-5">
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_MODIFY_PROMPTS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={modifying}
                        onClick={() => applyModify(td(chip))}
                        className="rounded-lg border border-line bg-surface-muted px-2.5 py-1 text-xs text-ink-muted transition-colors hover:border-accent hover:text-accent-text disabled:opacity-50"
                      >
                        {td(chip)}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleModify} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={modifyPrompt}
                      onChange={(e) => setModifyPrompt(e.target.value)}
                      placeholder={td('Modify this plan (e.g., Make Day 2 slower, add a waterfall stop...)')}
                      aria-label={td('Modify itinerary instruction')}
                      className="h-10 flex-1 rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={modifying || !modifyPrompt.trim()}
                      className="h-10 whitespace-nowrap rounded-lg border border-line bg-surface px-4 text-sm font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
                    >
                      {modifying ? td('Updating...') : td('Apply edit')}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* AI Assistant Chat Tab */
        <div className="mx-auto max-w-4xl rounded-xl border border-line bg-surface">
          <div className="border-b border-line px-6 py-4">
            <div className="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-lg font-semibold text-ink">
                  {t('assistantTitle')}
                </h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  {t('assistantSubtitle')}
                </p>
              </div>
              {messages.length > 1 && (
                <button
                  type="button"
                  onClick={handleClearChat}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-line bg-surface-muted px-3 text-xs font-medium text-ink-muted hover:border-accent hover:text-ink"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('clearChat')}</span>
                </button>
              )}
            </div>
            <div
              className={`mt-3 flex-wrap gap-2 ${messages.length > 1 ? 'hidden sm:flex' : 'flex'}`}
            >
              {STARTER_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={chatLoading}
                  onClick={() => sendChat(td(q))}
                  className="rounded-lg border border-line bg-surface-muted px-3 py-1.5 text-xs text-ink-muted transition-colors hover:border-accent hover:text-accent-text disabled:opacity-50"
                >
                  {td(q)}
                </button>
              ))}
            </div>
          </div>

          <div className="max-h-[480px] space-y-4 overflow-y-auto px-6 py-5" aria-live="polite">
            {messages.map((msg) => {
              const mentioned =
                msg.role === 'assistant' && msg.id !== 'welcome'
                  ? findMentionedDestinations(msg.content, destinations, 6)
                  : [];

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                      msg.role === 'user'
                        ? 'whitespace-pre-line bg-accent text-white'
                        : 'border border-line bg-surface-muted text-ink'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      msg.id === 'welcome' ? (
                        <SafeMarkdownText text={t('assistantGreeting')} />
                      ) : (
                        <SafeMarkdownText text={msg.content} />
                      )
                    ) : (
                      msg.content
                    )}
                  </div>

                  {msg.role === 'assistant' && msg.id !== 'welcome' && (
                    <div className="mt-1.5 flex max-w-[88%] flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-subtle">
                      <button
                        type="button"
                        onClick={() => handleCopyMessage(msg.id, msg.content)}
                        aria-label={td('Copy assistant response')}
                        className="inline-flex items-center gap-1 hover:text-ink"
                      >
                        {copiedMessageId === msg.id ? (
                          <Check className="h-3 w-3 text-accent-text" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        <span>{copiedMessageId === msg.id ? t('copied') : t('copy')}</span>
                      </button>

                      {mentioned.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{t('exploreLinksLabel')}</span>
                          {mentioned.map((d, idx) => (
                            <span key={d.id} className="inline-flex items-center gap-2">
                              {idx > 0 && <span aria-hidden="true">·</span>}
                              <Link
                                to={`/destinations/${d.slug}`}
                                className="font-medium text-accent-text hover:underline"
                              >
                                {td(d.name)}
                              </Link>
                            </span>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
            {chatLoading && (
              <div className="text-sm text-ink-muted">{t('draftingAdvice')}</div>
            )}
            {chatError && (
              <div
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200"
              >
                {td(chatError)}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChat(chatInput);
            }}
            className="border-t border-line px-6 py-4"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={t('assistantPlaceholder')}
                aria-label={td('Chat message')}
                className="h-11 flex-1 rounded-lg border border-line bg-surface-muted px-4 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
              />
              <button
                type="submit"
                disabled={chatLoading || !chatInput.trim()}
                aria-label={t('send')}
                className="inline-flex h-11 items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-5 text-sm font-medium text-white hover:bg-accent-hover disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>{t('send')}</span>
              </button>
            </div>
            <p className="mt-2 text-[11px] text-ink-subtle">
              {t('aiDisclaimer')}
            </p>
          </form>
        </div>
      )}
    </div>
  );
}
