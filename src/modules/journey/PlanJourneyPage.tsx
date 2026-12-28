import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Bike,
  Bus,
  Car,
  Check,
  Copy,
  Download,
  Footprints,
  MapPin,
  Pin,
  Plus,
  Route as RouteIcon,
  Save,
  Share2,
  Sparkles,
  Train,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  JourneyDayPlan,
  JourneyStop,
  JourneyTravelMode,
  SavedJourney,
} from '../../types/domain';
import { useAppState } from '../auth/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';
import { PlaceSearchInput } from './PlaceSearchInput';
import { JourneyRouteMap, type RouteComputationUpdate } from './JourneyRouteMap';
import { NearbyAttractionsPanel } from './NearbyAttractionsPanel';
import { WeatherForecastCard } from '../weather/WeatherForecastCard';
import {
  buildDefaultDayPlan,
  decodeJourneyShare,
  destinationToStop,
  encodeJourneyShare,
  estimateJourneyBudget,
  findDestinationsAlongCorridor,
  findLongestDetourStop,
  formatDistanceKm,
  formatDurationMillis,
  moveStop,
  optimizeIntermediateStops,
  TRAVEL_MODE_LABELS,
  type TripBudgetTier,
} from './journeyLogic';
import { exportJourneyToPdf } from './journeyPdf';

const INTEREST_OPTIONS = [
  'Temples',
  'Historical Places',
  'Nature & Hills',
  'Waterfalls',
  'Beaches',
  'Food Streets',
  'Wildlife',
  'Hidden Gems',
  'Family Friendly',
];

const MODE_OPTIONS: Array<{ id: JourneyTravelMode; label: string; icon: typeof Car }> = [
  { id: 'CAR', label: 'Car', icon: Car },
  { id: 'BIKE', label: 'Bike', icon: Bike },
  { id: 'BUS', label: 'Bus', icon: Bus },
  { id: 'TRAIN', label: 'Train', icon: Train },
  { id: 'WALKING', label: 'Walking', icon: Footprints },
];

const AI_QUICK_PROMPTS = [
  'Plan a 5-day road trip from Hyderabad to Tirupati with temples and historical places.',
  'Suggest scenic and famous places along my route.',
  'Remove the longest detour from my journey.',
  'Plan a family trip with a balanced pace and limited budget.',
];

interface AiRouteResponse {
  explanation: string;
  recommendedAction: 'add-stops' | 'replace-stops' | 'remove-detour' | 'advice-only';
  recommendedStopIds: string[];
  stopReasons: Array<{ id: string; name: string; reason: string }>;
  dayPlan: JourneyDayPlan[];
  cautionNote: string;
}

export function PlanJourneyPage() {
  const { destinations, journeys, saveJourney, duplicateJourney, deleteJourney } = useAppState();
  const { tx, td, aiLanguageLabel, formatCurrencyInr, formatNumber, formatDistanceKm: formatKm } = useLanguage();
  const [searchParams] = useSearchParams();

  const defaultStart: JourneyStop = useMemo(() => {
    const hyd = destinations.find((d) => d.id === 'charminar');
    return hyd
      ? destinationToStop(hyd, true)
      : {
          id: 'start-hyderabad',
          name: 'Hyderabad',
          city: 'Hyderabad',
          state: 'Telangana',
          lat: 17.385,
          lng: 78.4867,
          isMandatory: true,
          isCustom: false,
        };
  }, [destinations]);

  const defaultEnd: JourneyStop = useMemo(() => {
    const tpt = destinations.find((d) => d.id === 'tirumala-temple');
    return tpt
      ? destinationToStop(tpt, true)
      : {
          id: 'end-tirupati',
          name: 'Tirupati',
          city: 'Tirupati',
          state: 'Andhra Pradesh',
          lat: 13.6833,
          lng: 79.3474,
          isMandatory: true,
          isCustom: false,
        };
  }, [destinations]);

  const [journeyId, setJourneyId] = useState<string>(() => `journey-${Date.now()}`);
  const [title, setTitle] = useState('Hyderabad to Tirupati Heritage Journey');
  const [startStop, setStartStop] = useState<JourneyStop>(defaultStart);
  const [endStop, setEndStop] = useState<JourneyStop>(defaultEnd);
  const [intermediateStops, setIntermediateStops] = useState<JourneyStop[]>(() => {
    const starterIds = ['kurnool-fort-konda-reddy-buruju', 'gandikota', 'ahobilam-temple'];
    return starterIds
      .map((id) => destinations.find((d) => d.id === id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((d) => destinationToStop(d, false));
  });

  const [startDate, setStartDate] = useState('2027-01-16');
  const [daysCount, setDaysCount] = useState(4);
  const [travellers, setTravellers] = useState(4);
  const [travelMode, setTravelMode] = useState<JourneyTravelMode>('CAR');
  const [budgetTier, setBudgetTier] = useState<TripBudgetTier>('budget');
  const [roundTrip, setRoundTrip] = useState(false);
  const [customBudgetOverride, setCustomBudgetOverride] = useState<number | null>(null);
  const [interests, setInterests] = useState<string[]>(['Temples', 'Historical Places']);
  const [notes, setNotes] = useState('');
  const [dayPlan, setDayPlan] = useState<JourneyDayPlan[]>([]);
  const [aiExplanation, setAiExplanation] = useState('');

  const [routeUpdate, setRouteUpdate] = useState<RouteComputationUpdate | null>(null);
  const [nearbyAnchor, setNearbyAnchor] = useState<JourneyStop | null>(null);

  const estimatedBudget = useMemo(
    () =>
      estimateJourneyBudget({
        distanceKm: routeUpdate?.totalDistanceKm ?? 0,
        travelMode,
        daysCount,
        travellers,
        tier: budgetTier,
        roundTrip,
        isStraightLine: routeUpdate?.routeSource !== 'google-routes',
      }),
    [routeUpdate?.totalDistanceKm, routeUpdate?.routeSource, travelMode, daysCount, travellers, budgetTier, roundTrip],
  );

  const totalBudgetInr = customBudgetOverride ?? estimatedBudget.totalInr;

  // Custom stop inline form
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customCity, setCustomCity] = useState('');
  const [customState, setCustomState] = useState('Andhra Pradesh');
  const [customLat, setCustomLat] = useState('15.5');
  const [customLng, setCustomLng] = useState('78.5');
  const [customError, setCustomError] = useState('');

  // AI assistant state
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiRouteResponse | null>(null);

  // UI feedback
  const [toast, setToast] = useState<string | null>(null);
  const [copiedShare, setCopiedShare] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3200);
  };

  // Load saved journey or shared link from URL query params
  useEffect(() => {
    const loadId = searchParams.get('load');
    if (loadId) {
      const found = journeys.find((j) => j.id === loadId);
      if (found) {
        setJourneyId(found.id);
        setTitle(found.title);
        setStartStop(found.startLocation);
        setEndStop(found.endLocation);
        setIntermediateStops(found.intermediateStops);
        setStartDate(found.startDate);
        setDaysCount(found.daysCount);
        setTravellers(found.travellers);
        setTravelMode(found.travelMode);
        setCustomBudgetOverride(found.totalBudgetInr > 0 ? found.totalBudgetInr : null);
        setInterests(found.interests);
        setNotes(found.notes);
        setDayPlan(found.dayPlan ?? []);
        setAiExplanation(found.aiExplanation ?? '');
        showToast(`${td('Loaded')} "${found.title}"`);
      }
      return;
    }

    const shareToken = searchParams.get('share');
    if (shareToken) {
      const decoded = decodeJourneyShare(shareToken);
      if (decoded) {
        setJourneyId(`journey-${Date.now()}`);
        setTitle(decoded.title || 'Shared Journey');
        setStartStop({
          id: decoded.startId ? `stop-${decoded.startId}` : `start-${Date.now()}`,
          destinationId: decoded.startId,
          name: decoded.startName,
          city: decoded.startName,
          state: 'India',
          lat: decoded.startLat,
          lng: decoded.startLng,
          isMandatory: true,
          isCustom: !decoded.startId,
        });
        setEndStop({
          id: decoded.endId ? `stop-${decoded.endId}` : `end-${Date.now()}`,
          destinationId: decoded.endId,
          name: decoded.endName,
          city: decoded.endName,
          state: 'India',
          lat: decoded.endLat,
          lng: decoded.endLng,
          isMandatory: true,
          isCustom: !decoded.endId,
        });
        setIntermediateStops(
          decoded.stops.map((s, i) => ({
            id: s.id ? `stop-${s.id}` : `shared-stop-${i}`,
            destinationId: s.id,
            name: s.name,
            city: s.city,
            state: s.state,
            lat: s.lat,
            lng: s.lng,
            isMandatory: Boolean(s.m),
            isCustom: !s.id,
          })),
        );
        setTravelMode(decoded.mode);
        setDaysCount(decoded.days);
        setTravellers(decoded.travellers);
        setCustomBudgetOverride(decoded.budget > 0 ? decoded.budget : null);
        showToast(td('Shared journey loaded. Save it to keep a copy in My Journeys.'));
      }
      return;
    }

    const addId = searchParams.get('add');
    if (addId) {
      const dest = destinations.find((d) => d.id === addId);
      if (dest) {
        setIntermediateStops((prev) =>
          prev.some((s) => s.destinationId === dest.id) ? prev : [...prev, destinationToStop(dest, false)],
        );
        showToast(`${td('Added')} ${td(dest.name)}`);
      }
    }
  }, [searchParams]);

  const allStops = useMemo(
    () => [startStop, ...intermediateStops, endStop],
    [startStop, intermediateStops, endStop],
  );

  const existingIds = useMemo(() => {
    const s = new Set<string>();
    allStops.forEach((st) => {
      s.add(st.id);
      if (st.destinationId) s.add(st.destinationId);
    });
    return s;
  }, [allStops]);

  const longestDetour = useMemo(
    () => findLongestDetourStop(startStop, endStop, intermediateStops),
    [startStop, endStop, intermediateStops],
  );

  const [weatherStopId, setWeatherStopId] = useState<string>(endStop.id);
  const activeWeatherStop =
    allStops.find((st) => st.id === weatherStopId) ?? endStop;

  const handleOptimizeStops = () => {
    const result = optimizeIntermediateStops(startStop, endStop, intermediateStops);
    if (result.savedKm > 0) {
      setIntermediateStops(result.stops);
      setDayPlan([]);
      showToast(`${td('Optimized stop order: saved')} ~${formatKm(result.savedKm)}`);
    } else {
      showToast(td('Your stops are already in the shortest estimated order.'));
    }
  };

  const effectiveDayPlan = useMemo(
    () => (dayPlan.length > 0 ? dayPlan : buildDefaultDayPlan(allStops, daysCount)),
    [dayPlan, allStops, daysCount],
  );

  const buildCurrentJourneyObject = (status: SavedJourney['status'] = 'Planned'): SavedJourney => {
    const now = new Date().toISOString();
    return {
      id: journeyId,
      title: title.trim() || `${startStop.name} to ${endStop.name}`,
      startLocation: startStop,
      endLocation: endStop,
      intermediateStops,
      startDate,
      daysCount,
      travellers,
      travelMode,
      totalBudgetInr,
      interests,
      status,
      totalDistanceKm: routeUpdate?.totalDistanceKm,
      totalDurationMinutes: routeUpdate?.totalDurationMinutes,
      legs: routeUpdate?.legs,
      dayPlan: effectiveDayPlan,
      notes,
      aiExplanation,
      routeSource: routeUpdate?.routeSource,
      createdAt: now,
      updatedAt: now,
    };
  };

  const handleAddStop = (stop: JourneyStop) => {
    if (existingIds.has(stop.id) || (stop.destinationId && existingIds.has(stop.destinationId))) {
      showToast(`${td(stop.name)} — ${td('already in your route.')}`);
      return;
    }
    setIntermediateStops((prev) => [...prev, stop]);
    setDayPlan([]);
    showToast(`${td('Added')} ${td(stop.name)}`);
  };

  const handleAddCustomStop = () => {
    const lat = Number(customLat);
    const lng = Number(customLng);
    if (!customName.trim() || !customCity.trim()) {
      setCustomError(td('Enter both stop name and city.'));
      return;
    }
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      setCustomError(td('Enter valid latitude (-90 to 90) and longitude (-180 to 180).'));
      return;
    }
    setCustomError('');
    handleAddStop({
      id: `custom-${Date.now()}`,
      name: customName.trim(),
      city: customCity.trim(),
      state: customState.trim() || 'India',
      lat,
      lng,
      isMandatory: false,
      isCustom: true,
    });
    setCustomName('');
    setCustomCity('');
    setShowCustomForm(false);
  };

  const handleSwapEnds = () => {
    setStartStop(endStop);
    setEndStop(startStop);
    setIntermediateStops((prev) => [...prev].reverse());
    setDayPlan([]);
  };

  const handleToggleMandatory = (id: string) => {
    setIntermediateStops((prev) =>
      prev.map((s) => (s.id === id ? { ...s, isMandatory: !s.isMandatory } : s)),
    );
  };

  const handleRemoveStop = (id: string) => {
    setIntermediateStops((prev) => prev.filter((s) => s.id !== id));
    setDayPlan([]);
  };

  const handleRemoveLongestDetour = () => {
    if (!longestDetour) {
      showToast(td('No optional stops available to remove.'));
      return;
    }
    handleRemoveStop(longestDetour.stop.id);
    showToast(`${td('Removed longest detour')}: ${td(longestDetour.stop.name)} (~${formatKm(longestDetour.detourKm)})`);
  };

  const handleSaveJourney = (status: SavedJourney['status'] = 'Planned') => {
    saveJourney(buildCurrentJourneyObject(status));
    showToast(status === 'Draft' ? td('Draft saved to My Journeys.') : td('Journey saved to My Journeys.'));
  };

  const handleDuplicate = () => {
    handleSaveJourney('Planned');
    const clone = duplicateJourney(journeyId);
    if (clone) {
      setJourneyId(clone.id);
      setTitle(clone.title);
      showToast(td('Journey duplicated as a new draft.'));
    }
  };

  const handleDelete = () => {
    deleteJourney(journeyId);
    setJourneyId(`journey-${Date.now()}`);
    setIntermediateStops([]);
    setDayPlan([]);
    showToast(td('Removed saved copy and reset stops.'));
  };

  const handleShare = async () => {
    const encoded = encodeJourneyShare(buildCurrentJourneyObject('Planned'));
    const shareUrl = `${window.location.origin}/journey?share=${encoded}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      showToast(td('Shareable journey link copied to clipboard.'));
      window.setTimeout(() => setCopiedShare(false), 2400);
    } catch {
      showToast(`${td('Share URL ready')}: /journey?share=${encoded.slice(0, 16)}…`);
    }
  };

  const handleExportPdf = () => {
    exportJourneyToPdf(buildCurrentJourneyObject('Planned'));
    showToast(td('PDF itinerary downloaded.'));
  };

  const toggleInterest = (tag: string) => {
    setInterests((prev) => (prev.includes(tag) ? prev.filter((i) => i !== tag) : [...prev, tag]));
  };

  const handleAskAiAssistant = async (promptOverride?: string) => {
    const query = (promptOverride ?? aiPrompt).trim();
    if (query.length < 3) {
      setAiError(td('Describe your route request (for example: "Add temples between Hyderabad and Tirupati").'));
      return;
    }
    setAiLoading(true);
    setAiError(null);
    setAiResult(null);

    const corridorCandidates = findDestinationsAlongCorridor(
      destinations,
      startStop,
      endStop,
      200,
      36,
    );

    try {
      const res = await fetch('/api/ai/route-assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: query,
          startName: `${startStop.name} (${startStop.city}, ${startStop.state})`,
          endName: `${endStop.name} (${endStop.city}, ${endStop.state})`,
          travelMode,
          daysCount,
          travellers,
          budgetInr: totalBudgetInr,
          language: aiLanguageLabel,
          currentStops: intermediateStops.map((s) => s.name),
          corridorCatalog: corridorCandidates.map((d) => ({
            id: d.id,
            name: d.name,
            city: d.city,
            state: d.state,
            category: d.category,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `${td('Request failed')} (${res.status})`);
      }
      setAiResult(data as AiRouteResponse);
      setAiExplanation(data.explanation || '');
    } catch (err: unknown) {
      setAiError(err instanceof Error ? err.message : td('Unable to reach AI Smart Route Assistant.'));
    } finally {
      setAiLoading(false);
    }
  };

  const handleApplyAiRecommendations = () => {
    if (!aiResult) return;
    if (aiResult.recommendedAction === 'remove-detour') {
      handleRemoveLongestDetour();
      return;
    }
    const validNewStops = aiResult.recommendedStopIds
      .map((id) => destinations.find((d) => d.id === id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((d) => destinationToStop(d, false));

    if (aiResult.recommendedAction === 'replace-stops' && validNewStops.length > 0) {
      const keptMandatory = intermediateStops.filter((s) => s.isMandatory);
      const merged: JourneyStop[] = [...keptMandatory];
      for (const s of validNewStops) {
        if (!merged.some((m) => m.destinationId === s.destinationId)) merged.push(s);
      }
      setIntermediateStops(merged);
    } else if (validNewStops.length > 0) {
      setIntermediateStops((prev) => {
        const next = [...prev];
        for (const s of validNewStops) {
          if (!next.some((m) => m.destinationId === s.destinationId) && s.destinationId !== startStop.destinationId && s.destinationId !== endStop.destinationId) {
            next.push(s);
          }
        }
        return next;
      });
    }

    if (aiResult.dayPlan && aiResult.dayPlan.length > 0) {
      setDayPlan(aiResult.dayPlan);
    }
    showToast(td('AI suggestions applied. Google Maps is recalculating your route.'));
  };

  const activeNearbyAnchor = nearbyAnchor ?? endStop;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-line pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-accent">
            {td('Multi-Destination Route Studio')}
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold tracking-tight text-ink">
            {tx('journeyTitle')}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-ink-muted">
            {tx('journeySubtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleSaveJourney('Draft')}
            className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
          >
            {td('Save Draft')}
          </button>
          <button
            type="button"
            onClick={() => handleSaveJourney('Planned')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{td('Save Journey')}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{td('Export PDF')}</span>
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="mt-4 flex items-center justify-between rounded-lg border border-accent/30 bg-accent-soft px-4 py-2.5 text-sm font-medium text-accent"
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} aria-label={td('Dismiss notification')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Split Workspace */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Journey Inputs & Multi-Stop Builder */}
        <div className="space-y-5 lg:col-span-5">
          {/* Core Parameters */}
          <section className="rounded-xl border border-line bg-surface p-5 space-y-4">
            <div>
              <label htmlFor="journey-title" className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Journey title')}
              </label>
              <input
                id="journey-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm font-medium text-ink focus:border-accent focus:outline-none"
              />
            </div>

            {/* Start & Destination */}
            <div className="space-y-3 rounded-lg border border-line bg-canvas p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-emerald-600 dark:text-emerald-400">
                    {td('Starting Location')}
                  </span>
                  <div className="truncate text-sm font-semibold text-ink">{td(startStop.name)}</div>
                  <div className="truncate text-xs text-ink-subtle">{td(startStop.city)}, {td(startStop.state)}</div>
                </div>
                <button
                  type="button"
                  onClick={handleSwapEnds}
                  title={td('Swap start and destination')}
                  aria-label={td('Swap starting location and final destination')}
                  className="rounded-lg border border-line bg-surface p-2 text-ink-muted hover:text-ink"
                >
                  <ArrowLeftRight className="h-4 w-4" />
                </button>
              </div>
              <PlaceSearchInput
                catalog={destinations}
                placeholder={td('Change starting location...')}
                onSelect={(s) => {
                  setStartStop({ ...s, isMandatory: true });
                  setDayPlan([]);
                }}
              />

              <div className="border-t border-line pt-3">
                <span className="text-[11px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                  {td('Final Destination')}
                </span>
                <div className="truncate text-sm font-semibold text-ink">{td(endStop.name)}</div>
                <div className="truncate text-xs text-ink-subtle">{td(endStop.city)}, {td(endStop.state)}</div>
                <div className="mt-2">
                  <PlaceSearchInput
                    catalog={destinations}
                    placeholder={td('Change final destination...')}
                    onSelect={(s) => {
                      setEndStop({ ...s, isMandatory: true });
                      setDayPlan([]);
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Travel Modes */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">{td('Travel mode')}</span>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {MODE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = travelMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTravelMode(opt.id)}
                      className={`flex flex-col items-center gap-1 rounded-lg border py-2 px-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'border-accent bg-accent text-white'
                          : 'border-line bg-canvas text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{td(opt.label)}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Date, Days, Travellers, Budget */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Start date')}</label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Days')}</label>
                <input
                  type="number"
                  min={1}
                  max={21}
                  value={daysCount}
                  onChange={(e) => setDaysCount(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Travellers')}</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={travellers}
                  onChange={(e) => setTravellers(Math.max(1, Number(e.target.value) || 1))}
                  className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink tabular-nums"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <label className="text-xs font-medium text-ink-muted">{td('Budget (INR)')}</label>
                  {customBudgetOverride !== null && (
                    <button
                      type="button"
                      onClick={() => setCustomBudgetOverride(null)}
                      className="text-[10px] font-medium text-accent-text hover:underline"
                    >
                      {td('Use est.')}
                    </button>
                  )}
                </div>
                <input
                  type="number"
                  min={0}
                  step={500}
                  value={totalBudgetInr}
                  onChange={(e) => {
                    const val = Math.max(0, Number(e.target.value) || 0);
                    setCustomBudgetOverride(val);
                  }}
                  className="w-full rounded-lg border border-line bg-canvas px-2.5 py-2 text-xs text-ink tabular-nums"
                />
              </div>
            </div>

            {/* Budget Tier & One-way / Round-trip */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2">
              <div className="flex items-center gap-1" role="group" aria-label={td('Budget style')}>
                {([
                  { id: 'budget', label: 'Budget' },
                  { id: 'mid', label: 'Mid-Range' },
                  { id: 'luxury', label: 'Luxury' },
                ] as const).map((tierOpt) => (
                  <button
                    key={tierOpt.id}
                    type="button"
                    onClick={() => {
                      setBudgetTier(tierOpt.id);
                      setCustomBudgetOverride(null);
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                      budgetTier === tierOpt.id
                        ? 'bg-accent text-white'
                        : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                    }`}
                  >
                    {td(tierOpt.label)}
                  </button>
                ))}
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-ink-muted">
                <input
                  type="checkbox"
                  checked={roundTrip}
                  onChange={(e) => {
                    setRoundTrip(e.target.checked);
                    setCustomBudgetOverride(null);
                  }}
                  className="h-3.5 w-3.5 rounded border-line text-accent focus:ring-accent"
                />
                <span>{td('Round trip')}</span>
              </label>
            </div>

            {/* Interests */}
            <div>
              <span className="mb-1.5 block text-xs font-medium text-ink-muted">{td('Interests')}</span>
              <div className="flex flex-wrap gap-1.5">
                {INTEREST_OPTIONS.map((tag) => {
                  const selected = interests.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => toggleInterest(tag)}
                      className={`rounded-md border px-2 py-1 text-[11px] font-medium transition-colors ${
                        selected
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-line bg-canvas text-ink-muted hover:text-ink'
                      }`}
                    >
                      {td(tag)}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Intermediate Multi-Destination Stop Manager */}
          <section className="rounded-xl border border-line bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-ink">
                {td('Intermediate Stops')} ({formatNumber(intermediateStops.length)})
              </h2>
              <div className="flex items-center gap-2">
                {longestDetour && (
                  <button
                    type="button"
                    onClick={handleRemoveLongestDetour}
                    className="text-[11px] font-medium text-amber-700 hover:underline dark:text-amber-300"
                    title={`${td('Remove')} ${td(longestDetour.stop.name)} (+${formatKm(longestDetour.detourKm)})`}
                  >
                    {td('Drop longest detour')}
                  </button>
                )}
                {intermediateStops.length >= 2 && (
                  <button
                    type="button"
                    onClick={handleOptimizeStops}
                    data-testid="optimize-stops-btn"
                    className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent-soft px-2 py-1 text-[11px] font-semibold text-accent-text hover:bg-accent hover:text-white transition-colors"
                    title={td('Reorder intermediate stops to minimize estimated straight-line detour')}
                  >
                    <Wand2 className="h-3 w-3" />
                    <span>{td('Optimize order')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowCustomForm((v) => !v)}
                  className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
                >
                  <Plus className="h-3 w-3" />
                  <span>{td('Custom stop')}</span>
                </button>
              </div>
            </div>

            <PlaceSearchInput
              catalog={destinations}
              placeholder={td('Search & add stops (e.g., Kurnool, Gandikota, Ahobilam)...')}
              onSelect={handleAddStop}
            />

            {showCustomForm && (
              <div className="space-y-2.5 rounded-lg border border-line bg-canvas p-3">
                <div className="text-xs font-semibold text-ink">{td('Add custom coordinates stop')}</div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    placeholder={td('Stop name')}
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    type="text"
                    placeholder={td('City')}
                    value={customCity}
                    onChange={(e) => setCustomCity(e.target.value)}
                    className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    placeholder={td('Latitude')}
                    value={customLat}
                    onChange={(e) => setCustomLat(e.target.value)}
                    className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-ink tabular-nums"
                  />
                  <input
                    type="number"
                    step="0.0001"
                    placeholder={td('Longitude')}
                    value={customLng}
                    onChange={(e) => setCustomLng(e.target.value)}
                    className="rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-ink tabular-nums"
                  />
                </div>
                <input
                  type="text"
                  placeholder={td('State / UT')}
                  value={customState}
                  onChange={(e) => setCustomState(e.target.value)}
                  className="w-full rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                />
                {customError && <p className="text-xs text-rose-600 dark:text-rose-400">{customError}</p>}
                <button
                  type="button"
                  onClick={handleAddCustomStop}
                  className="rounded-md bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  {td('Add custom stop')}
                </button>
              </div>
            )}

            {intermediateStops.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line p-4 text-center text-xs text-ink-subtle">
                {td('Direct route selected. Add stops above or ask the AI Route Assistant to recommend destinations along the way.')}
              </p>
            ) : (
              <ul className="space-y-2" aria-label={td('Ordered intermediate stops')}>
                {intermediateStops.map((stop, idx) => (
                  <li
                    key={stop.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-line bg-canvas px-3 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${
                          stop.isMandatory ? 'bg-amber-600' : 'bg-[#1b4332]'
                        }`}
                      >
                        {formatNumber(idx + 1)}
                      </span>
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => setNearbyAnchor(stop)}
                          className="block truncate text-left text-xs font-semibold text-ink hover:text-accent"
                          title={td('Show nearby attractions around this stop')}
                        >
                          {td(stop.name)}
                        </button>
                        <div className="truncate text-[11px] text-ink-subtle">
                          {td(stop.city)}, {td(stop.state)}
                          {stop.isMandatory ? ` · ${td('Mandatory')}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleToggleMandatory(stop.id)}
                        aria-label={stop.isMandatory ? `${td('Optional')} — ${td(stop.name)}` : `${td('Mandatory')} — ${td(stop.name)}`}
                        title={stop.isMandatory ? td('Mandatory stop (click to make optional)') : td('Mark as mandatory stop')}
                        className={`rounded p-1 transition-colors ${
                          stop.isMandatory
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                            : 'text-ink-subtle hover:bg-surface-muted hover:text-ink'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => setIntermediateStops((prev) => moveStop(prev, idx, -1))}
                        aria-label={`${td('Move earlier')} — ${td(stop.name)}`}
                        className="rounded p-1 text-ink-subtle hover:bg-surface-muted hover:text-ink disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === intermediateStops.length - 1}
                        onClick={() => setIntermediateStops((prev) => moveStop(prev, idx, 1))}
                        aria-label={`${td('Move later')} — ${td(stop.name)}`}
                        className="rounded p-1 text-ink-subtle hover:bg-surface-muted hover:text-ink disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveStop(stop.id)}
                        aria-label={`${td('Remove')} ${td(stop.name)}`}
                        className="rounded p-1 text-ink-subtle hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* AI Smart Route Assistant */}
          <section className="rounded-xl border border-line bg-surface p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" />
              <h2 className="font-display text-base font-semibold text-ink">{td('AI Smart Route Assistant')}</h2>
            </div>
            <p className="text-xs text-ink-muted">
              {td('Ask our travel assistant to suggest stops along your corridor, adjust pacing, or drop detours. Recommendations are matched to real catalog places and verified on Google Maps.')}
            </p>

            <div className="flex flex-wrap gap-1.5">
              {AI_QUICK_PROMPTS.map((q) => {
                const label = td(q);
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => {
                      setAiPrompt(label);
                      void handleAskAiAssistant(label);
                    }}
                    className="rounded-md border border-line bg-canvas px-2 py-1 text-left text-[11px] text-ink-muted transition-colors hover:border-accent hover:text-accent"
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAskAiAssistant();
                }}
                placeholder={td("Ask e.g. 'Add two heritage temples between Hyderabad and Tirupati'...")}
                className="min-w-0 flex-1 rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                disabled={aiLoading}
                onClick={() => void handleAskAiAssistant()}
                className="shrink-0 rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {aiLoading ? td('Thinking…') : td('Ask AI')}
              </button>
            </div>

            {aiError && (
              <div className="rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                {aiError}
              </div>
            )}

            {aiResult && (
              <div className="space-y-3 rounded-lg border border-accent/30 bg-accent-soft/50 p-3.5 text-xs">
                <p className="leading-relaxed text-ink">{aiResult.explanation}</p>
                {aiResult.stopReasons.length > 0 && (
                  <ul className="space-y-1.5">
                    {aiResult.stopReasons.map((sr) => (
                      <li key={sr.id} className="text-ink-muted">
                        <span className="font-semibold text-ink">{td(sr.name)}:</span> {sr.reason}
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-[11px] text-ink-subtle">{aiResult.cautionNote}</p>
                <button
                  type="button"
                  onClick={handleApplyAiRecommendations}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>
                    {aiResult.recommendedAction === 'remove-detour'
                      ? td('Remove longest detour now')
                      : td('Apply recommended stops & plan')}
                  </span>
                </button>
              </div>
            )}
          </section>
        </div>

        {/* RIGHT COLUMN: Live Route Map, Summary, Segment Breakdown & Nearby */}
        <div className="space-y-5 lg:col-span-7">
          <JourneyRouteMap
            start={startStop}
            end={endStop}
            intermediates={intermediateStops}
            travelMode={travelMode}
            onRouteComputed={setRouteUpdate}
          />

          {/* Summary Strip */}
          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <div>
                <div className="text-[11px] font-medium text-ink-subtle">{td('Total Distance')}</div>
                <div className="mt-0.5 font-display text-lg font-bold text-ink tabular-nums">
                  {routeUpdate ? formatKm(routeUpdate.totalDistanceKm) : '—'}
                </div>
                <div className="text-[10px] text-ink-subtle">
                  {routeUpdate?.routeSource === 'google-routes' ? td('Google Maps routed') : td('Straight-line est.')}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-ink-subtle">{td('Est. Travel Time')}</div>
                <div className="mt-0.5 font-display text-lg font-bold text-ink tabular-nums">
                  {routeUpdate?.routeSource === 'google-routes' && routeUpdate.totalDurationMinutes > 0
                    ? formatDurationMillis(routeUpdate.totalDurationMinutes * 60000)
                    : td('Verify on map')}
                </div>
                <div className="text-[10px] text-ink-subtle">{td(TRAVEL_MODE_LABELS[travelMode])}</div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-ink-subtle">{td('Stops & Days')}</div>
                <div className="mt-0.5 font-display text-lg font-bold text-ink tabular-nums">
                  {formatNumber(allStops.length)} {td('stops')} · {formatNumber(daysCount)}d
                </div>
                <div className="text-[10px] text-ink-subtle">{formatNumber(travellers)} {td('traveller(s)')}</div>
              </div>
              <div>
                <div className="text-[11px] font-medium text-ink-subtle">
                  {customBudgetOverride !== null ? td('Custom Budget') : td('Estimated Budget')}
                </div>
                <div className="mt-0.5 font-display text-lg font-bold text-ink tabular-nums">
                  {formatCurrencyInr(totalBudgetInr)}
                </div>
                <div className="text-[10px] text-ink-subtle">
                  ~{formatCurrencyInr(Math.round(totalBudgetInr / Math.max(travellers, 1)))}/{td('person')} · ~{formatCurrencyInr(Math.round(totalBudgetInr / Math.max(daysCount, 1)))}/{td('day')}
                </div>
              </div>
            </div>

            {/* Realistic India Cost Breakdown */}
            <div className="mt-4 rounded-lg border border-line bg-canvas p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                  {td('Estimated trip cost breakdown')} ({td(budgetTier === 'mid' ? 'Mid-Range' : budgetTier === 'luxury' ? 'Luxury' : 'Budget')} · {roundTrip ? td('Round trip') : td('One-way')})
                </div>
                <span className="font-mono text-[10px] text-ink-subtle">
                  {formatKm(estimatedBudget.distanceUsedKm)} {routeUpdate?.routeSource !== 'google-routes' ? `(${td('est. road')})` : ''}
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
                <div className="rounded-md bg-surface px-2.5 py-2 border border-line/70">
                  <div className="text-[10px] text-ink-subtle">{td('Transport')}</div>
                  <div className="mt-0.5 font-semibold text-ink tabular-nums">{formatCurrencyInr(estimatedBudget.transportInr)}</div>
                  <div className="text-[10px] text-ink-subtle">{estimatedBudget.transportRateLabel}</div>
                </div>
                <div className="rounded-md bg-surface px-2.5 py-2 border border-line/70">
                  <div className="text-[10px] text-ink-subtle">{td('Stay')}</div>
                  <div className="mt-0.5 font-semibold text-ink tabular-nums">{formatCurrencyInr(estimatedBudget.stayInr)}</div>
                  <div className="text-[10px] text-ink-subtle">
                    {estimatedBudget.nights > 0
                      ? `${estimatedBudget.nights} ${td(estimatedBudget.nights === 1 ? 'night' : 'nights')} × ${estimatedBudget.rooms} ${td(estimatedBudget.rooms === 1 ? 'room' : 'rooms')}`
                      : td('Same-day trip')}
                  </div>
                </div>
                <div className="rounded-md bg-surface px-2.5 py-2 border border-line/70">
                  <div className="text-[10px] text-ink-subtle">{td('Food')}</div>
                  <div className="mt-0.5 font-semibold text-ink tabular-nums">{formatCurrencyInr(estimatedBudget.foodInr)}</div>
                  <div className="text-[10px] text-ink-subtle">{daysCount}d × {travellers} {td('pax')}</div>
                </div>
                <div className="rounded-md bg-surface px-2.5 py-2 border border-line/70">
                  <div className="text-[10px] text-ink-subtle">{td('Local & entry')}</div>
                  <div className="mt-0.5 font-semibold text-ink tabular-nums">{formatCurrencyInr(estimatedBudget.localInr)}</div>
                  <div className="text-[10px] text-ink-subtle">{td('Autos, tickets & buffer')}</div>
                </div>
              </div>
              <p className="mt-2 text-[10px] text-ink-subtle">
                {td('Estimated using typical 2025–2026 India averages (petrol ₹95–102/L, bus ₹1.4–3/km, train ₹0.6–2.6/km, hotels ₹1.1k–10.5k/room/night). Actual fares vary by season and booking.')}
              </p>
            </div>

            {/* Segment Distances */}
            {routeUpdate && routeUpdate.legs.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  <RouteIcon className="h-3.5 w-3.5 text-accent" />
                  <span>{td('Leg-by-leg breakdown')}</span>
                </h3>
                <div className="mt-2.5 divide-y divide-line">
                  {routeUpdate.legs.map((leg, i) => (
                    <div key={`${leg.fromLabel}-${leg.toLabel}-${i}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">
                      <span className="font-medium text-ink">
                        {formatNumber(i + 1)}. {td(leg.fromLabel)} → {td(leg.toLabel)}
                      </span>
                      <span className="font-mono text-ink-muted tabular-nums">
                        {formatDistanceKm(leg.distanceMeters)}
                        {leg.durationMillis > 0 ? ` · ${formatDurationMillis(leg.durationMillis)}` : ` (${td('est. straight-line')})`}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Day-by-Day Itinerary */}
            <div className="mt-5 border-t border-line pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {td('Multi-day itinerary outline')}
                </h3>
                <Link to="/dashboard?tab=journeys" className="text-xs font-medium text-accent hover:underline">
                  {td('View My Journeys')} →
                </Link>
              </div>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {effectiveDayPlan.map((dp) => (
                  <div key={dp.day} className="rounded-lg border border-line bg-canvas p-3">
                    <div className="text-xs font-bold text-accent">{td('Day')} {formatNumber(dp.day)}</div>
                    <div className="mt-0.5 text-sm font-semibold text-ink">{td(dp.title)}</div>
                    <div className="mt-1 flex items-center gap-1 text-[11px] text-ink-muted">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{dp.stops.map((st) => td(st)).join(' → ')}</span>
                    </div>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink-subtle">{td(dp.notes)}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Journey Notes & Secondary Actions */}
            <div className="mt-5 border-t border-line pt-4 space-y-3">
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={td('Add trip notes (hotel preferences, temple darshan reminders, fuel stops)...')}
                className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleDuplicate}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>{td('Duplicate')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                >
                  {copiedShare ? <Check className="h-3.5 w-3.5 text-accent" /> : <Share2 className="h-3.5 w-3.5" />}
                  <span>{copiedShare ? td('Link copied') : td('Share link')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{td('Delete')}</span>
                </button>
              </div>
            </div>
          </section>

          {/* Nearby Recommendations anchored to Destination or clicked stop */}
          <NearbyAttractionsPanel
            anchor={activeNearbyAnchor}
            catalog={destinations}
            existingIds={existingIds}
            onAddStop={handleAddStop}
          />

          {/* Live Route Weather via Open-Meteo */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="me-1 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                {td('Route weather')}:
              </span>
              {allStops.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setWeatherStopId(st.id)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeWeatherStop.id === st.id
                      ? 'border-accent bg-accent text-white'
                      : 'border-line bg-surface text-ink-muted hover:text-ink'
                  }`}
                >
                  {td(st.name)}
                </button>
              ))}
            </div>
            <WeatherForecastCard
              latitude={activeWeatherStop.lat}
              longitude={activeWeatherStop.lng}
              placeName={td(activeWeatherStop.name)}
              days={7}
              compact
            />
          </div>
        </div>
      </div>
    </div>
  );
}
