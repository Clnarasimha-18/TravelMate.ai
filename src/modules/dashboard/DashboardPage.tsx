import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Copy,
  FileDown,
  LogIn,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  Route,
  Share2,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { DESTINATION_CATEGORIES } from '../../config/appConfig';
import { useAppState } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { ThemeSegmentedControl } from '../theme/ThemeSwitcher';
import { DestinationCard } from '../../components/ui/DestinationCard';
import { EmptyState } from '../../components/ui/EmptyState';
import { ProfileVerificationSection } from '../../components/ui/ProfileVerificationSection';
import { TRAVEL_MODE_LABELS, encodeJourneyShare } from '../journey/journeyLogic';
import { exportJourneyToPdf } from '../journey/journeyPdf';
import { useLanguage } from '../i18n/LanguageContext';
import type { Destination, SavedJourney, SavedTrip } from '../../types/domain';

type DashboardTab = 'journeys' | 'favourites' | 'trips' | 'suggest' | 'settings';

export function DashboardPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = (searchParams.get('tab') as DashboardTab | null) ?? 'journeys';
  const validInitial: DashboardTab = ['journeys', 'favourites', 'trips', 'suggest', 'settings'].includes(initialTab)
    ? initialTab
    : 'journeys';

  const {
    user,
    isAdmin,
    authLoading,
    authError,
    syncStatus,
    signInWithGoogle,
    signOutUser,
    destinations,
    favouriteIds,
    trips,
    updateTripStatus,
    deleteTrip,
    journeys,
    duplicateJourney,
    updateJourneyStatus,
    deleteJourney,
    suggestions,
    submitSuggestion,
    profile,
    updateProfile,
  } = useAppState();
  const { resolvedTheme } = useTheme();
  const { tx, td, formatCurrencyInr, formatDate, formatNumber } = useLanguage();

  const [tab, setTab] = useState<DashboardTab>(validInitial);
  const [toast, setToast] = useState('');

  // Profile form state
  const [nameInput, setNameInput] = useState(profile.name);
  const [homeCityInput, setHomeCityInput] = useState(profile.homeCity);
  const [styleInput, setStyleInput] = useState(profile.preferredStyle);
  const [photoInput, setPhotoInput] = useState(profile.photoUrl ?? '');
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [profileErrorMsg, setProfileErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(profile.name);
    setHomeCityInput(profile.homeCity);
    setStyleInput(profile.preferredStyle);
    setPhotoInput(profile.photoUrl ?? '');
  }, [profile.name, profile.homeCity, profile.preferredStyle, profile.photoUrl]);

  const handlePhotoFileSelected = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showNotice(td('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 256;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const scale = Math.max(size / img.width, size / img.height);
        const sw = size / scale;
        const sh = size / scale;
        const sx = (img.width - sw) / 2;
        const sy = (img.height - sh) / 2;
        ctx.drawImage(img, sx, sy, sw, sh, 0, 0, size, size);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        setPhotoInput(compressed);
        showNotice(td('Photo ready — click Save profile to apply.'));
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  // Community destination suggestion form state
  const [sugName, setSugName] = useState('');
  const [sugState, setSugState] = useState('Andhra Pradesh');
  const [sugDistrict, setSugDistrict] = useState('');
  const [sugCity, setSugCity] = useState('');
  const [sugCategory, setSugCategory] = useState<Destination['category']>('hidden-gems');
  const [sugDescription, setSugDescription] = useState('');
  const [sugSourceNote, setSugSourceNote] = useState('');
  const [sugLat, setSugLat] = useState('');
  const [sugLng, setSugLng] = useState('');
  const [sugError, setSugError] = useState('');

  const favDestinations = destinations.filter((d) => favouriteIds.includes(d.id));

  const showNotice = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 3000);
  };

  const handleTabChange = (next: DashboardTab) => {
    setTab(next);
    setSearchParams(next === 'journeys' ? {} : { tab: next }, { replace: true });
  };

  const handleCopyShareLink = async (journey: SavedJourney) => {
    try {
      const token = encodeJourneyShare(journey);
      const url = `${window.location.origin}/journey?share=${encodeURIComponent(token)}`;
      await navigator.clipboard.writeText(url);
      showNotice(`Share link copied for "${journey.title}".`);
    } catch {
      showNotice('Could not copy automatically — open the journey to share.');
    }
  };

  const handleExportPdf = (journey: SavedJourney) => {
    try {
      exportJourneyToPdf(journey);
      showNotice(`PDF itinerary exported for "${journey.title}".`);
    } catch {
      showNotice('PDF export failed in this browser.');
    }
  };

  const handleSuggestionSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!sugName.trim() || !sugCity.trim() || sugDescription.trim().length < 20) {
      setSugError('Please add a place name, city, and at least 20 characters describing it.');
      return;
    }
    const lat = sugLat.trim() ? Number(sugLat) : undefined;
    const lng = sugLng.trim() ? Number(sugLng) : undefined;
    if ((lat !== undefined && (Number.isNaN(lat) || lat < 6 || lat > 38)) ||
        (lng !== undefined && (Number.isNaN(lng) || lng < 68 || lng > 98))) {
      setSugError('Optional coordinates must fall within India (Lat 6–38, Lng 68–98).');
      return;
    }
    setSugError('');
    submitSuggestion({
      name: sugName.trim(),
      state: sugState.trim(),
      district: sugDistrict.trim() || sugCity.trim(),
      city: sugCity.trim(),
      category: sugCategory,
      description: sugDescription.trim(),
      sourceNote: sugSourceNote.trim() || 'Community submission',
      latitude: lat,
      longitude: lng,
      submittedBy: profile.name,
    });
    setSugName('');
    setSugDistrict('');
    setSugCity('');
    setSugDescription('');
    setSugSourceNote('');
    setSugLat('');
    setSugLng('');
    showNotice('Suggestion submitted to the Admin moderation queue.');
  };

  const myPendingCount = suggestions.filter((s) => s.status === 'pending').length;

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            {tx('dashboardTitle')}
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            {tx('dashboardSubtitle')} · {profile.name} · {profile.homeCity}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleTabChange('settings')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted whitespace-nowrap shrink-0"
          >
            <Pencil className="h-4 w-4 text-accent-text" />
            <span>{td('Edit Profile')}</span>
          </button>
          <Link
            to="/journey"
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            <span>{td('Plan New Journey')}</span>
          </Link>
          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="h-4 w-4 text-gold" />
              <span>{td('Admin Console')}</span>
              {myPendingCount > 0 && (
                <span className="ml-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300 tabular-nums">
                  {formatNumber(myPendingCount)}
                </span>
              )}
            </Link>
          )}
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent"
        >
          {td(toast)}
        </div>
      )}

      {/* Summary metrics */}
      <div className="mb-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-ink-muted">{td('Multi-stop journeys')}</div>
          <div className="mt-1 font-display text-3xl font-semibold text-ink tabular-nums">
            {formatNumber(journeys.length)}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-ink-muted">{td('Saved favourites')}</div>
          <div className="mt-1 font-display text-3xl font-semibold text-ink tabular-nums">
            {formatNumber(favDestinations.length)}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-ink-muted">{td('Planned & upcoming')}</div>
          <div className="mt-1 font-display text-3xl font-semibold text-ink tabular-nums">
            {formatNumber(
              journeys.filter((j) => j.status !== 'Completed').length +
                trips.filter((t) => t.status !== 'Completed').length,
            )}
          </div>
        </div>
        <div className="rounded-xl border border-line bg-surface p-5">
          <div className="text-xs text-ink-muted">{td('Submitted places')}</div>
          <div className="mt-1 font-display text-3xl font-semibold text-ink tabular-nums">
            {formatNumber(suggestions.length)}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-1 rounded-lg bg-surface-muted p-1 w-fit border border-line/60" role="tablist">
        {(
          [
            { id: 'journeys', label: `${td('My Journeys')} (${formatNumber(journeys.length)})` },
            { id: 'favourites', label: `${td('Favourites')} (${formatNumber(favDestinations.length)})` },
            { id: 'trips', label: `${td('Saved Trips')} (${formatNumber(trips.length)})` },
            { id: 'suggest', label: td('Suggest a Place') },
            { id: 'settings', label: td('Settings & Theme') },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => handleTabChange(item.id)}
            className={`rounded-md px-3.5 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
              tab === item.id
                ? 'bg-surface text-ink shadow-sm'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* MY JOURNEYS TAB */}
      {tab === 'journeys' && (
        journeys.length === 0 ? (
          <EmptyState
            title={td('No multi-stop journeys saved yet')}
            description={td('Plan a road, train, bus, or bike trip across multiple Indian destinations and save it here to edit, share, or export to PDF.')}
            action={
              <Link
                to="/journey"
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
              >
                {td('Plan Your Journey')}
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {journeys.map((j) => (
              <div
                key={j.id}
                className="rounded-xl border border-line bg-surface p-6 transition-colors hover:border-line"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                      <span className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-0.5 font-medium text-accent">
                        <Route className="h-3 w-3" />
                        {td(TRAVEL_MODE_LABELS[j.travelMode])}
                      </span>
                      <span>{td(j.status)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatNumber(j.daysCount)} {td('days')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatNumber(j.travellers)} {td('travellers')}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatCurrencyInr(j.totalBudgetInr)}</span>
                      {j.startDate && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{formatDate(j.startDate)}</span>
                        </>
                      )}
                    </div>

                    <h3 className="mt-2 font-display text-xl font-semibold text-ink">
                      {td(j.title)}
                    </h3>

                    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-ink-muted">
                      <MapPin className="h-3.5 w-3.5 text-accent shrink-0" />
                      <span className="font-medium text-ink">{td(j.startLocation.name)}</span>
                      {j.intermediateStops.map((s) => (
                        <span key={s.id} className="inline-flex items-center gap-1.5">
                          <ArrowRight className="h-3 w-3 text-ink-subtle rtl:rotate-180" />
                          <span>{td(s.name)}</span>
                        </span>
                      ))}
                      <ArrowRight className="h-3 w-3 text-ink-subtle rtl:rotate-180" />
                      <span className="font-medium text-ink">{td(j.endLocation.name)}</span>
                    </div>

                    {j.notes && (
                      <p className="mt-2 text-xs leading-relaxed text-ink-subtle">{td(j.notes)}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={j.status}
                      aria-label={`${td('Change status')}: ${td(j.title)}`}
                      onChange={(e) =>
                        updateJourneyStatus(j.id, e.target.value as SavedJourney['status'])
                      }
                      className="h-9 rounded-lg border border-line bg-surface-muted px-2.5 text-xs font-medium text-ink"
                    >
                      <option value="Draft">{td('Draft')}</option>
                      <option value="Planned">{td('Planned')}</option>
                      <option value="Completed">{td('Completed')}</option>
                    </select>

                    <Link
                      to={`/journey?load=${encodeURIComponent(j.id)}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-medium text-white hover:bg-accent-hover whitespace-nowrap"
                    >
                      <span>{td('Open & Edit')}</span>
                      <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => {
                        const copy = duplicateJourney(j.id);
                        if (copy) showNotice(`Duplicated as "${copy.title}".`);
                      }}
                      title={td('Duplicate journey')}
                      aria-label={`${td('Duplicate journey')}: ${td(j.title)}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
                    >
                      <Copy className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopyShareLink(j)}
                      title={td('Copy share link')}
                      aria-label={`${td('Copy share link')}: ${td(j.title)}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
                    >
                      <Share2 className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportPdf(j)}
                      title={td('Export PDF itinerary')}
                      aria-label={`${td('Export PDF itinerary')}: ${td(j.title)}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:bg-surface-muted hover:text-ink"
                    >
                      <FileDown className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        deleteJourney(j.id);
                        showNotice(`Deleted journey "${j.title}".`);
                      }}
                      title={td('Delete journey')}
                      aria-label={`${td('Delete journey')}: ${td(j.title)}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {/* FAVOURITES TAB */}
      {tab === 'favourites' && (
        favDestinations.length === 0 ? (
          <EmptyState
            title={td('No favourites saved yet')}
            description={td('Tap the heart icon on any destination card to save places you want to revisit or add to a journey.')}
            action={
              <Link
                to="/explore"
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
              >
                {td('Explore Destinations')}
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {favDestinations.map((dest) => (
              <DestinationCard key={dest.id} destination={dest} />
            ))}
          </div>
        )
      )}

      {/* SAVED TRIPS TAB */}
      {tab === 'trips' && (
        trips.length === 0 ? (
          <EmptyState
            title={td('No trips planned yet')}
            description={td('Add places from destination pages or generate a complete day-by-day itinerary in the AI Travel Planner.')}
            action={
              <Link
                to="/planner"
                className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white hover:bg-accent-hover"
              >
                {td('Open AI Planner')}
              </Link>
            }
          />
        ) : (
          <div className="space-y-4">
            {trips.map((trip) => {
              const stops = trip.destinationIds
                .map((id) => destinations.find((d) => d.id === id))
                .filter((d): d is NonNullable<typeof d> => Boolean(d));
              return (
                <div
                  key={trip.id}
                  className="rounded-xl border border-line bg-surface p-6"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                      <div className="text-xs text-ink-muted">
                        {td(trip.status)} · <span className="tabular-nums">{formatNumber(trip.travellers)} {td('travellers')}</span> · {td(trip.budgetLevel)}
                        {trip.startDate ? ` · ${formatDate(trip.startDate)}` : ''}
                      </div>
                      <h3 className="mt-1 font-display text-xl font-semibold text-ink">
                        {td(trip.title)}
                      </h3>
                      {trip.notes && (
                        <p className="mt-1.5 text-sm text-ink-muted">{td(trip.notes)}</p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={trip.status}
                        aria-label={`${td('Change status')}: ${td(trip.title)}`}
                        onChange={(e) =>
                          updateTripStatus(trip.id, e.target.value as SavedTrip['status'])
                        }
                        className="h-9 rounded-lg border border-line bg-surface-muted px-3 text-xs font-medium text-ink"
                      >
                        <option value="Planning">{td('Planning')}</option>
                        <option value="Upcoming">{td('Upcoming')}</option>
                        <option value="Completed">{td('Completed')}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => deleteTrip(trip.id)}
                        aria-label={`${td('Delete trip')}: ${td(trip.title)}`}
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-line text-ink-muted hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:hover:border-red-800 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {stops.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                      {stops.map((s) => (
                        <Link
                          key={s.id}
                          to={`/destinations/${s.slug}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink-muted hover:border-accent hover:text-accent"
                        >
                          <span>{td(s.name)}</span>
                          <ArrowRight className="h-3 w-3 rtl:rotate-180" />
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )
      )}

      {/* SUGGEST A PLACE TAB */}
      {tab === 'suggest' && (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <form
            onSubmit={handleSuggestionSubmit}
            className="space-y-4 rounded-xl border border-line bg-surface p-6 lg:col-span-6"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">
                {td('Suggest a Missing Destination')}
              </h2>
              <p className="mt-1 text-xs text-ink-muted">
                {td('Submissions enter the Admin moderation queue before publishing into the live destination catalog and route planner.')}
              </p>
            </div>

            {sugError && (
              <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                {td(sugError)}
              </p>
            )}

            <div>
              <label htmlFor="sug-name" className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Place name')} *
              </label>
              <input
                id="sug-name"
                type="text"
                value={sugName}
                onChange={(e) => setSugName(e.target.value)}
                placeholder={td('e.g. Horsley Hills')}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="sug-state" className="mb-1 block text-xs font-medium text-ink-muted">
                  {td('State / UT')} *
                </label>
                <input
                  id="sug-state"
                  type="text"
                  value={sugState}
                  onChange={(e) => setSugState(e.target.value)}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sug-district" className="mb-1 block text-xs font-medium text-ink-muted">
                  {td('District')}
                </label>
                <input
                  id="sug-district"
                  type="text"
                  value={sugDistrict}
                  onChange={(e) => setSugDistrict(e.target.value)}
                  placeholder={td('Optional')}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="sug-city" className="mb-1 block text-xs font-medium text-ink-muted">
                  {td('City / Town')} *
                </label>
                <input
                  id="sug-city"
                  type="text"
                  value={sugCity}
                  onChange={(e) => setSugCity(e.target.value)}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <label htmlFor="sug-cat" className="mb-1 block text-xs font-medium text-ink-muted">
                  {td('Category')}
                </label>
                <select
                  id="sug-cat"
                  value={sugCategory}
                  onChange={(e) => setSugCategory(e.target.value as Destination['category'])}
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-2 text-sm text-ink"
                >
                  {DESTINATION_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{td(c.label)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="sug-lat" className="mb-1 block text-xs font-medium text-ink-muted">
                  {td('Latitude (optional)')}
                </label>
                <input
                  id="sug-lat"
                  type="number"
                  step="0.0001"
                  value={sugLat}
                  onChange={(e) => setSugLat(e.target.value)}
                  placeholder="13.65"
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="sug-lng" className="mb-1 block text-xs font-medium text-ink-muted">
                  {td('Longitude (optional)')}
                </label>
                <input
                  id="sug-lng"
                  type="number"
                  step="0.0001"
                  value={sugLng}
                  onChange={(e) => setSugLng(e.target.value)}
                  placeholder="78.40"
                  className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink tabular-nums"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sug-desc" className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Why visit this place?')} *
              </label>
              <textarea
                id="sug-desc"
                rows={3}
                value={sugDescription}
                onChange={(e) => setSugDescription(e.target.value)}
                placeholder={td('Share heritage context, viewpoints, or why travellers along nearby routes should stop here.')}
                className="w-full rounded-lg border border-line bg-surface-muted px-3 py-2 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sug-src" className="mb-1 block text-xs font-medium text-ink-muted">
                {td('Official tourism link or source note')}
              </label>
              <input
                id="sug-src"
                type="text"
                value={sugSourceNote}
                onChange={(e) => setSugSourceNote(e.target.value)}
                placeholder={td('e.g. State tourism portal')}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink"
              />
            </div>

            <button
              type="submit"
              className="rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-hover"
            >
              {td('Submit for Review')}
            </button>
          </form>

          <div className="space-y-3 lg:col-span-6">
            <h3 className="font-display text-base font-semibold text-ink">
              {td('Your Submissions')} ({formatNumber(suggestions.length)})
            </h3>
            {suggestions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-surface p-6 text-sm text-ink-muted">
                {td('No submissions yet. Places you suggest appear here along with their approval status.')}
              </div>
            ) : (
              suggestions.map((s) => (
                <div key={s.id} className="rounded-xl border border-line bg-surface p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium text-ink">{td(s.name)}</div>
                      <div className="text-xs text-ink-muted">
                        {td(s.city)}{s.district ? `, ${td(s.district)}` : ''} · {td(s.state)}
                      </div>
                    </div>
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold capitalize ${
                        s.status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : s.status === 'rejected'
                            ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {td(s.status)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-ink-muted">{td(s.description)}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* SETTINGS & THEME TAB */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              setProfileErrorMsg(null);
              const trimmedPhoto = photoInput.trim();
              if (
                trimmedPhoto &&
                !trimmedPhoto.startsWith('https://') &&
                !trimmedPhoto.startsWith('data:image/')
              ) {
                setProfileErrorMsg(td('Photo URL must start with https:// (or use Upload photo).'));
                return;
              }
              updateProfile({
                name: nameInput.trim() || 'Guest Traveller',
                homeCity: homeCityInput.trim() || 'Hyderabad',
                preferredStyle: styleInput,
                photoUrl: trimmedPhoto,
              });
              const msg = user
                ? td('Profile saved successfully!')
                : td('Preferences saved locally.');
              setProfileSavedMsg(msg);
              showNotice(msg);
              window.setTimeout(() => setProfileSavedMsg(null), 4000);
            }}
            className="space-y-5 rounded-xl border border-line bg-surface p-6 lg:col-span-7"
          >
            {/* Account & Cloud Firestore Sync Panel */}
            <div className="rounded-xl border border-line bg-surface-muted p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-sm font-semibold text-ink">
                      {user ? td('Signed in with Google') : td('Guest browsing mode')}
                    </h2>
                    {user && isAdmin && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-gold-soft px-2 py-0.5 text-[11px] font-semibold text-ink">
                        <ShieldCheck className="h-3 w-3 text-gold" />
                        {td('Admin')}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                    {user
                      ? `${user.email ?? ''} · ${
                          syncStatus === 'cloud'
                            ? td('Synced to Supabase')
                            : syncStatus === 'syncing'
                              ? td('Syncing cloud records…')
                              : td('Local fallback active')
                        }`
                      : td('Sign in with Google to save favourites, multi-stop journeys, preferences, and suggestions securely in your account.')}
                  </p>
                </div>
                {user ? (
                  <button
                    type="button"
                    onClick={() => void signOutUser()}
                    disabled={authLoading}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span>{td('Sign out')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signInWithGoogle()}
                    disabled={authLoading}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
                  >
                    <LogIn className="h-3.5 w-3.5" />
                    <span>{authLoading ? td('Signing in…') : td('Sign in with Google')}</span>
                  </button>
                )}
              </div>
              {authError && (
                <p className="mt-3 rounded-lg border border-red-300/60 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                  {td(authError)}
                </p>
              )}
              {!user && (
                <p className="mt-2.5 text-[11px] text-ink-subtle">
                  {td('Need Email/Password registration as well? Enable the Email/Password provider in Firebase Console under Authentication → Sign-in method.')}
                </p>
              )}
            </div>

            {/* Profile Picture */}
            <div className="rounded-xl border border-line bg-canvas/60 p-4">
              <label className="mb-3 block text-xs font-semibold text-ink">
                {td('Profile picture')}
              </label>
              <div className="flex flex-wrap items-center gap-4">
                {photoInput ? (
                  <img
                    src={photoInput}
                    alt={nameInput || 'Profile avatar'}
                    referrerPolicy="no-referrer"
                    className="h-16 w-16 shrink-0 rounded-full border-2 border-gold/50 object-cover shadow-sm"
                  />
                ) : (
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-accent text-xl font-bold text-white shadow-sm">
                    {(nameInput || 'T').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover">
                      <Camera className="h-3.5 w-3.5" />
                      <span>{td('Upload photo')}</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={(e) => handlePhotoFileSelected(e.target.files?.[0])}
                      />
                    </label>
                    {photoInput && (
                      <button
                        type="button"
                        onClick={() => setPhotoInput('')}
                        className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span>{td('Remove')}</span>
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    inputMode="url"
                    value={photoInput.startsWith('data:') ? '' : photoInput}
                    onChange={(e) => {
                      setPhotoInput(e.target.value);
                      setProfileErrorMsg(null);
                    }}
                    placeholder={td('Or paste an https:// image URL (syncs across devices)')}
                    className="h-9 w-full rounded-lg border border-line bg-surface px-3 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
                  />
                  {photoInput.startsWith('data:') && (
                    <p className="text-[11px] text-ink-subtle">
                      {td('Uploaded photo is saved on this device. Paste an https:// URL to sync across all devices.')}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="prof-name" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {td('Display name')}
              </label>
              <input
                id="prof-name"
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-city" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {td('Home city')}
              </label>
              <input
                id="prof-city"
                type="text"
                value={homeCityInput}
                onChange={(e) => setHomeCityInput(e.target.value)}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="prof-style" className="mb-1.5 block text-xs font-medium text-ink-muted">
                {td('Preferred travel pace')}
              </label>
              <select
                id="prof-style"
                value={styleInput}
                onChange={(e) => setStyleInput(e.target.value as typeof styleInput)}
                className="h-10 w-full rounded-lg border border-line bg-surface-muted px-3 text-sm text-ink focus:border-accent focus:outline-none"
              >
                <option value="Balanced">{td('Balanced')}</option>
                <option value="Cultural">{td('Cultural')}</option>
                <option value="Nature">{td('Nature')}</option>
                <option value="Relaxed">{td('Relaxed')}</option>
              </select>
            </div>

            <ProfileVerificationSection onNotice={showNotice} />

            {profileErrorMsg && (
              <p
                role="alert"
                className="rounded-lg border border-rose-300/60 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
              >
                {profileErrorMsg}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                className="rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-hover"
              >
                {td('Save profile')}
              </button>
              {profileSavedMsg && (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {profileSavedMsg}
                </span>
              )}
            </div>
          </form>

          <div className="space-y-4 rounded-xl border border-line bg-surface p-6 lg:col-span-5 h-fit">
            <div>
              <h2 className="font-display text-lg font-semibold text-ink">{td('Appearance')}</h2>
              <p className="mt-1 text-xs text-ink-muted">
                {td('Switch between Light Mode, Dark Mode, or match your device automatically. Saved across refreshes without flashing.')}
              </p>
            </div>
            <ThemeSegmentedControl />
            <p className="text-xs text-ink-subtle">
              {td('Active display mode')}: <span className="font-medium text-ink capitalize">{td(resolvedTheme)}</span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
