import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FolderTree,
  Globe2,
  HardDrive,
  History,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  LogOut,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { DESTINATION_CATEGORIES, getCategoryLabel } from '../../config/appConfig';
import type {
  Attraction,
  BackupStatus,
  ContentStatus,
  Destination,
  DestinationCategoryId,
  DestinationType,
  ImageBackupRecord,
  LocalizedPlaceText,
} from '../../types/domain';
import { useAppState } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import { useLanguage } from '../i18n/LanguageContext';
import { slugifyDestinationName } from '../destinations/repository';
import { LocationPickerMap, type PickedLocation } from './LocationPickerMap';
import { AttractionManager } from './AttractionManager';
import { FreeInteractiveMap, type FreeMapMarker } from '../../components/ui/FreeInteractiveMap';
import {
  computeImageBackupSummary,
  inferBackupStatusFromUrl,
  inferIndiaRegionFromState,
  isSafeImageAssetUrl,
  planDestinationDelete,
  validateGlobalCoordinates,
} from '../attractions/attractionsLogic';
import {
  cascadeDeleteOrDetachAttractions,
  fetchAllAttractionsAdmin,
  fetchImageBackupsAdmin,
  saveImageBackupAdmin,
} from '../attractions/attractionsService';
import { PlaceSuggestionsManager } from './PlaceSuggestionsManager';
import {
  fetchPlaceSuggestionsAdmin,
  subscribePlaceSuggestionsAdmin,
} from '../suggestions/placeSuggestionsService';
import type { PlaceSuggestion } from '../../types/domain';
import { Inbox } from 'lucide-react';

type AdminSection =
  | 'overview'
  | 'add-destination'
  | 'manage-destinations'
  | 'manage-attractions'
  | 'community-suggestions'
  | 'locations'
  | 'images'
  | 'categories'
  | 'backups';

const REGION_OPTIONS: Destination['region'][] = [
  'South India',
  'North India',
  'West India',
  'East India',
  'Central India',
  'Northeast India',
];

const TYPE_OPTIONS: DestinationType[] = [
  'Heritage',
  'Spiritual',
  'Nature',
  'Coastal',
  'Urban',
  'Adventure',
  'Leisure',
];

const QUICK_LOCALES = [
  { code: 'te', label: 'Telugu (తెలుగు)' },
  { code: 'hi', label: 'Hindi (हिन्दी)' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'kn', label: 'Kannada (ಕನ್ನಡ)' },
  { code: 'ml', label: 'Malayalam (മലയാളം)' },
  { code: 'ur', label: 'Urdu (اردو)' },
  { code: 'fr', label: 'French (Français)' },
  { code: 'es', label: 'Spanish (Español)' },
];

interface DestinationFormState {
  id: string | null;
  name: string;
  category: DestinationCategoryId;
  type: DestinationType;
  region: Destination['region'];
  country: string;
  state: string;
  district: string;
  city: string;
  placeId: string;
  latitude: number;
  longitude: number;
  shortDescription: string;
  description: string;
  bestSeason: string;
  idealDuration: string;
  openingNote: string;
  entryFeeNote: string;
  officialSourceLabel: string;
  imageUrl: string;
  galleryText: string;
  travelTipsText: string;
  status: ContentStatus;
  isFeatured: boolean;
  isTrending: boolean;
  isHiddenGem: boolean;
  translations: Record<string, LocalizedPlaceText>;
}

const EMPTY_DEST_FORM: DestinationFormState = {
  id: null,
  name: '',
  category: 'temples-spiritual',
  type: 'Spiritual',
  region: 'South India',
  country: 'India',
  state: '',
  district: '',
  city: '',
  placeId: '',
  latitude: 13.6288,
  longitude: 79.4192,
  shortDescription: '',
  description: '',
  bestSeason: 'October–March',
  idealDuration: '1–2 days',
  openingNote: 'Confirm current visiting timings locally before travelling.',
  entryFeeNote: 'Confirm current entry fee or ticket policy locally.',
  officialSourceLabel: 'TravelMate AI Admin',
  imageUrl: '',
  galleryText: '',
  travelTipsText: '',
  status: 'published',
  isFeatured: false,
  isTrending: false,
  isHiddenGem: false,
  translations: {},
};

function toFormState(dest: Destination): DestinationFormState {
  return {
    id: dest.id,
    name: dest.name,
    category: dest.category,
    type: dest.type,
    region: dest.region,
    country: dest.country || 'India',
    state: dest.state || '',
    district: dest.district ?? '',
    city: dest.city || '',
    placeId: dest.placeId ?? '',
    latitude: dest.latitude,
    longitude: dest.longitude,
    shortDescription: dest.shortDescription,
    description: dest.description,
    bestSeason: dest.visitingInfo?.bestSeason ?? 'October–March',
    idealDuration: dest.visitingInfo?.idealDuration ?? '1–2 days',
    openingNote: dest.visitingInfo?.openingNote ?? '',
    entryFeeNote: dest.visitingInfo?.entryFeeNote ?? '',
    officialSourceLabel: dest.visitingInfo?.officialSourceLabel ?? 'TravelMate AI Admin',
    imageUrl: dest.imageUrl ?? '',
    galleryText: (dest.galleryUrls ?? []).join('\n'),
    travelTipsText: (dest.travelTips ?? []).join('\n'),
    status: dest.status === 'draft' ? 'draft' : 'published',
    isFeatured: dest.isFeatured,
    isTrending: dest.isTrending,
    isHiddenGem: dest.isHiddenGem,
    translations: dest.translations ? { ...dest.translations } : {},
  };
}

export function AdminPage() {
  const {
    user,
    authReady,
    isAdmin,
    adminVerifying,
    verifyAdminSession,
    signOutUser,
    destinations,
    addDestination,
    updateDestination,
    deleteDestination,
    toggleFeatured,
    suggestions,
    approveSuggestion,
    rejectSuggestion,
    resetCatalog,
  } = useAppState();
  const { resolvedTheme } = useTheme();
  const { td, languageCode } = useLanguage();

  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [section, setSection] = useState<AdminSection>(
    initialTab === 'community-suggestions' || initialTab === 'add-destination' || initialTab === 'manage-attractions'
      ? initialTab
      : 'overview',
  );

  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'community-suggestions' || tab === 'add-destination' || tab === 'manage-attractions') {
      setSection(tab);
    }
  }, [searchParams]);
  const [form, setForm] = useState<DestinationFormState>(EMPTY_DEST_FORM);
  const [showPreview, setShowPreview] = useState(false);
  const [showTranslations, setShowTranslations] = useState(false);
  const [activeLocale, setActiveLocale] = useState('te');
  const [banner, setBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Catalog filters
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DestinationCategoryId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | ContentStatus>('all');

  // Linked attractions, backup state & community place suggestions
  const [attractions, setAttractions] = useState<Attraction[]>([]);
  const [backups, setBackups] = useState<ImageBackupRecord[]>([]);
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSuggestion[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [newSubmissionAlert, setNewSubmissionAlert] = useState<PlaceSuggestion | null>(null);
  const seenSuggestionIdsRef = useRef<Set<string> | null>(null);
  const notifWrapperRef = useRef<HTMLDivElement>(null);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [selectedAttrDestId, setSelectedAttrDestId] = useState<string>(destinations[0]?.id ?? '');
  const [findingPhoto, setFindingPhoto] = useState(false);

  const handleAutoFindPhoto = async () => {
    const cleanName = form.name.trim();
    if (!cleanName) {
      setBanner({ type: 'err', text: td('Enter or pick a destination name first, then click Auto-find HD photo.') });
      return;
    }
    setFindingPhoto(true);
    setBanner(null);
    try {
      const url = `/api/destination-photo?name=${encodeURIComponent(cleanName)}&city=${encodeURIComponent(form.city.trim())}&state=${encodeURIComponent(form.state.trim())}`;
      const r = await fetch(url);
      const data = (await r.json()) as { imageUrl?: string; attribution?: string };
      if (!r.ok || !data.imageUrl) {
        setBanner({ type: 'err', text: td('No free HD photo found automatically for that place. Paste an image URL manually.') });
        return;
      }
      setForm((prev) => ({
        ...prev,
        imageUrl: data.imageUrl!,
        officialSourceLabel: prev.officialSourceLabel || data.attribution || 'Wikimedia Commons',
      }));
      setBanner({ type: 'ok', text: td(`Found HD photo for ${cleanName}!`) });
    } catch {
      setBanner({ type: 'err', text: td('Could not fetch an HD photo right now. Please try again.') });
    } finally {
      setFindingPhoto(false);
    }
  };

  // Delete destination modal
  const [deleteTarget, setDeleteTarget] = useState<Destination | null>(null);

  // Location overview map selection
  const [selectedMapPin, setSelectedMapPin] = useState<{
    kind: 'destination' | 'attraction';
    id: string;
    name: string;
    subtitle: string;
    lat: number;
    lng: number;
  } | null>(null);

  // Image management quick editor
  const [imageEdits, setImageEdits] = useState<Record<string, string>>({});
  const [backupNotes, setBackupNotes] = useState<Record<string, { url: string; status: BackupStatus; attribution: string; license: string }>>({});
  const [backupSaveStates, setBackupSaveStates] = useState<Record<string, 'saving' | 'saved' | 'error'>>({});
  const [bulkSavingBackups, setBulkSavingBackups] = useState(false);
  const backupAutoSaveTimersRef = useRef<Record<string, number>>({});

  // Persistent Admin Dashboard History of Changes log
  interface AdminHistoryEntry {
    id: string;
    action: 'Added' | 'Updated' | 'Deleted' | 'Image' | 'Backup' | 'Attraction' | 'Publish';
    target: string;
    detail: string;
    actor: string;
    at: string;
  }
  const HISTORY_KEY = 'tm_admin_change_history_v1';
  const [changeHistory, setChangeHistory] = useState<AdminHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem('tm_admin_change_history_v1');
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? (parsed as AdminHistoryEntry[]).slice(0, 80) : [];
    } catch {
      return [];
    }
  });

  const recordAdminHistory = (
    action: AdminHistoryEntry['action'],
    target: string,
    detail: string,
  ) => {
    const entry: AdminHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      action,
      target,
      detail,
      actor: user?.email || 'Admin',
      at: new Date().toISOString(),
    };
    setChangeHistory((prev) => {
      const next = [entry, ...prev].slice(0, 80);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota
      }
      return next;
    });
  };

  useEffect(() => {
    return () => {
      Object.values(backupAutoSaveTimersRef.current).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const mapsApiKey = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (notifWrapperRef.current && !notifWrapperRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  useEffect(() => {
    if (!authReady || !user || !isAdmin || !user.emailVerified) return;
    let active = true;
    setLoadingCloud(true);
    Promise.all([
      fetchAllAttractionsAdmin().catch(() => [] as Attraction[]),
      fetchImageBackupsAdmin().catch(() => [] as ImageBackupRecord[]),
    ]).then(([attrList, backupList]) => {
      if (!active) return;
      setAttractions(attrList);
      setBackups(backupList);
      setLoadingCloud(false);
    });

    // Real-time in-app admin notifications for community place suggestions
    const unsubscribeSuggestions = subscribePlaceSuggestionsAdmin(
      (sugList) => {
        if (!active) return;
        const incomingIds = new Set(sugList.map((item) => item.suggestionId));
        if (seenSuggestionIdsRef.current !== null) {
          const newestPending = sugList.find(
            (item) => item.status === 'pending' && !seenSuggestionIdsRef.current!.has(item.suggestionId),
          );
          if (newestPending) {
            setNewSubmissionAlert(newestPending);
          }
        }
        seenSuggestionIdsRef.current = incomingIds;
        setPlaceSuggestions(sugList);
      },
      () => {
        // Keep UI calm if listener encounters a transient error
      },
    );

    return () => {
      active = false;
      unsubscribeSuggestions();
    };
  }, [authReady, user, user?.emailVerified, isAdmin]);

  const reloadAdminData = async () => {
    setLoadingCloud(true);
    const [attrList, backupList, sugList] = await Promise.all([
      fetchAllAttractionsAdmin().catch(() => [] as Attraction[]),
      fetchImageBackupsAdmin().catch(() => [] as ImageBackupRecord[]),
      fetchPlaceSuggestionsAdmin().catch(() => [] as PlaceSuggestion[]),
    ]);
    setAttractions(attrList);
    setBackups(backupList);
    setPlaceSuggestions(sugList);
    setLoadingCloud(false);
  };

  // KPIs
  const publishedCount = useMemo(
    () => destinations.filter((d) => (d.status ?? 'published') === 'published').length,
    [destinations],
  );
  const draftCount = destinations.length - publishedCount;

  const recentlyAdded = useMemo(
    () =>
      [...destinations]
        .filter((d) => Boolean(d.createdAt))
        .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
        .slice(0, 5),
    [destinations],
  );

  const recentlyUpdated = useMemo(
    () =>
      [...destinations]
        .filter((d) => Boolean(d.updatedAt))
        .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
        .slice(0, 5),
    [destinations],
  );

  const filteredDestinations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return destinations.filter((d) => {
      if (categoryFilter !== 'all' && d.category !== categoryFilter) return false;
      const st = d.status ?? 'published';
      if (statusFilter !== 'all' && st !== statusFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.city.toLowerCase().includes(q) ||
        d.state.toLowerCase().includes(q) ||
        (d.country || '').toLowerCase().includes(q) ||
        (d.district || '').toLowerCase().includes(q)
      );
    });
  }, [destinations, searchQuery, categoryFilter, statusFilter]);

  const attractionCountsByDest = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const a of attractions) {
      counts[a.parentDestinationId] = (counts[a.parentDestinationId] ?? 0) + 1;
    }
    return counts;
  }, [attractions]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, { destinations: number; attractions: number }> = {};
    for (const cat of DESTINATION_CATEGORIES) {
      counts[cat.id] = { destinations: 0, attractions: 0 };
    }
    for (const d of destinations) {
      if (counts[d.category]) counts[d.category].destinations += 1;
    }
    for (const a of attractions) {
      if (counts[a.category]) counts[a.category].attractions += 1;
    }
    return counts;
  }, [destinations, attractions]);

  const backupSummary = useMemo(
    () => computeImageBackupSummary(destinations, attractions, backups),
    [destinations, attractions, backups],
  );

  const backupByKey = useMemo(() => {
    const record: Record<string, ImageBackupRecord> = {};
    for (const b of backups) {
      record[`${b.entityType}:${b.entityId}`] = b;
    }
    return record;
  }, [backups]);

  const pendingPlaceSuggestions = useMemo(
    () => placeSuggestions.filter((s) => s.status === 'pending'),
    [placeSuggestions],
  );
  const pendingPlaceSuggestionsCount = pendingPlaceSuggestions.length;

  const adminOverviewMarkers = useMemo<FreeMapMarker[]>(() => {
    const destMarkers: FreeMapMarker[] = destinations.map((d) => ({
      id: `dest-${d.id}`,
      lat: d.latitude,
      lng: d.longitude,
      title: d.name,
      subtitle: `${d.city}, ${d.state}`,
      kind: 'primary',
      color: '#047857',
      label: '★',
    }));
    const attrMarkers: FreeMapMarker[] = attractions.map((a) => ({
      id: `attr-${a.id}`,
      lat: a.latitude,
      lng: a.longitude,
      title: a.name,
      subtitle: `${a.city}, ${a.state}`,
      kind: 'attraction',
      color: '#d97706',
      label: '●',
    }));
    return [...destMarkers, ...attrMarkers];
  }, [destinations, attractions]);

  // Live server-side check when opening /admin so expired/revoked sessions lose access immediately.
  useEffect(() => {
    if (!authReady || !user || !user.emailVerified) return;
    void verifyAdminSession();
  }, [authReady, user?.uid, user?.emailVerified, verifyAdminSession]);

  // Strict route protection
  if (!authReady || (user && user.emailVerified && adminVerifying)) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-4xl flex-col items-center justify-center gap-3 px-4">
        <Loader2 className="h-6 w-6 animate-spin text-accent-text" />
        <p className="text-sm text-ink-muted">{td('Verifying administrator session...')}</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/admin/login" replace />;
  }

  if (!user.emailVerified || !isAdmin) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16">
        <div className="rounded-2xl border border-rose-300/70 bg-rose-50 p-8 text-center dark:border-rose-500/30 dark:bg-rose-950/40">
          <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-400" />
          <h1 className="mt-4 font-display text-2xl font-semibold text-ink">
            {td('Access denied — Owner only')}
          </h1>
          <p className="mt-2 text-sm text-ink-muted">
            {td('Signed in as')} <span className="font-medium text-ink">{user.email}</span>.{' '}
            {td('Server-side verification confirmed this account does not have administrator privileges.')}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void signOutUser()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              {td('Sign out')}
            </button>
            <Link
              to="/"
              className="rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
            >
              {td('Return home')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const handleLocationPicked = (picked: PickedLocation) => {
    setForm((prev) => ({
      ...prev,
      name: prev.name || picked.placeName,
      city: picked.city || prev.city,
      district: picked.district || prev.district,
      state: picked.state || prev.state,
      country: picked.country || prev.country,
      region:
        (picked.country || prev.country).toLowerCase() === 'india'
          ? inferIndiaRegionFromState(picked.state || prev.state, prev.region)
          : prev.region,
      latitude: picked.latitude,
      longitude: picked.longitude,
      placeId: picked.placeId || prev.placeId,
    }));
  };

  const handleSaveDestination = (e: FormEvent, statusOverride?: ContentStatus) => {
    e.preventDefault();
    setBanner(null);

    const status = statusOverride ?? form.status;
    if (form.name.trim().length < 2) {
      setBanner({ type: 'err', text: td('Destination name must be at least 2 characters.') });
      return;
    }
    if (form.city.trim().length < 2 || form.state.trim().length < 2) {
      setBanner({ type: 'err', text: td('City and state/province are required. Select a place from location search.') });
      return;
    }
    if (!validateGlobalCoordinates(form.latitude, form.longitude)) {
      setBanner({ type: 'err', text: td('Valid latitude (-90..90) and longitude (-180..180) are required.') });
      return;
    }
    if (form.imageUrl.trim() && !isSafeImageAssetUrl(form.imageUrl.trim())) {
      setBanner({ type: 'err', text: td('Image URL must start with https:// or /.') });
      return;
    }

    const galleryUrls = form.galleryText
      .split(/\n|,/)
      .map((s) => s.trim())
      .filter((u) => isSafeImageAssetUrl(u))
      .slice(0, 12);

    const travelTips = form.travelTipsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    const isEditing = Boolean(form.id);
    const id = form.id ?? `${slugifyDestinationName(form.name)}-${Date.now().toString().slice(-4)}`;
    const existing = form.id ? destinations.find((d) => d.id === form.id) : undefined;
    const nowIso = new Date().toISOString();

    const dest: Destination = {
      id,
      slug: existing?.slug ?? id,
      name: form.name.trim(),
      country: form.country.trim() || 'India',
      state: form.state.trim(),
      district: form.district.trim(),
      city: form.city.trim(),
      region: form.region,
      category: form.category,
      type: form.type,
      shortDescription: form.shortDescription.trim() || form.description.trim().slice(0, 180) || form.name.trim(),
      description: form.description.trim() || form.shortDescription.trim() || form.name.trim(),
      latitude: Number(form.latitude),
      longitude: Number(form.longitude),
      placeId: form.placeId.trim() || undefined,
      popularityScore: existing?.popularityScore ?? 80,
      isFeatured: form.isFeatured,
      isTrending: form.isTrending,
      isHiddenGem: form.isHiddenGem,
      status,
      imageUrl: form.imageUrl.trim() || existing?.imageUrl || undefined,
      galleryUrls: galleryUrls.length > 0 ? galleryUrls : (form.imageUrl.trim() ? [form.imageUrl.trim()] : existing?.galleryUrls ?? []),
      attractions: existing?.attractions ?? [],
      nearbyIds: existing?.nearbyIds ?? [],
      travelTips: travelTips.length > 0 ? travelTips : existing?.travelTips ?? ['Confirm current timings and entry rules locally.'],
      tags: existing?.tags ?? [form.category, form.state.toLowerCase()],
      visitingInfo: {
        bestSeason: form.bestSeason.trim() || 'October–March',
        idealDuration: form.idealDuration.trim() || '1–2 days',
        openingNote: form.openingNote.trim() || 'Confirm current hours locally.',
        entryFeeNote: form.entryFeeNote.trim() || 'Confirm current fee policy locally.',
        officialSourceLabel: form.officialSourceLabel.trim() || 'TravelMate AI Admin',
      },
      verificationStatus: 'verified-overview',
      translations: Object.fromEntries(
        Object.entries(form.translations).filter(([, val]) =>
          Boolean(val.name?.trim() || val.shortDescription?.trim() || val.description?.trim()),
        ),
      ),
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
      createdBy: existing?.createdBy ?? user.uid,
      updatedBy: user.uid,
    };

    if (isEditing) {
      updateDestination(dest);
      recordAdminHistory('Updated', dest.name, `Saved destination (${status}) in ${dest.city}, ${dest.state}`);
      setBanner({ type: 'ok', text: `${td('Updated')} "${dest.name}" (${status}).` });
    } else {
      addDestination(dest);
      setSelectedAttrDestId(dest.id);
      recordAdminHistory('Added', dest.name, `Created destination (${status}) in ${dest.city}, ${dest.state}`);
      setBanner({
        type: 'ok',
        text: `${td('Created')} "${dest.name}" (${status}). ${td('You can now add key attractions with their own locations.')}`,
      });
    }
    setForm(EMPTY_DEST_FORM);
    setShowPreview(false);
    setSection('manage-destinations');
  };

  const handleConfirmDeleteDestination = async (mode: 'cascade' | 'detach' | 'cancel') => {
    if (!deleteTarget || mode === 'cancel') {
      setDeleteTarget(null);
      return;
    }
    const plan = planDestinationDelete(attractions, deleteTarget.id, mode);
    if (mode === 'cascade' && plan.toDeleteIds.length > 0) {
      await cascadeDeleteOrDetachAttractions(plan.toDeleteIds, 'cascade', user.uid);
      setAttractions((prev) => prev.filter((a) => !plan.toDeleteIds.includes(a.id)));
    } else if (mode === 'detach' && plan.toDetachIds.length > 0) {
      await cascadeDeleteOrDetachAttractions(plan.toDetachIds, 'detach', user.uid);
      setAttractions((prev) =>
        prev.map((a) =>
          plan.toDetachIds.includes(a.id)
            ? { ...a, parentDestinationId: 'unassigned', status: 'draft' }
            : a,
        ),
      );
    }
    deleteDestination(deleteTarget.id);
    recordAdminHistory(
      'Deleted',
      deleteTarget.name,
      mode === 'cascade' ? 'Deleted with linked attractions' : 'Deleted (linked attractions detached to draft)',
    );
    setBanner({
      type: 'ok',
      text: `${td('Deleted')} "${deleteTarget.name}" (${mode === 'cascade' ? td('linked attractions deleted') : td('linked attractions detached to draft')}).`,
    });
    setDeleteTarget(null);
  };

  const handleSaveImageOverride = (dest: Destination) => {
    const nextUrl = (imageEdits[dest.id] ?? '').trim();
    if (!isSafeImageAssetUrl(nextUrl)) {
      setBanner({ type: 'err', text: td('Enter a valid https:// or / image URL.') });
      return;
    }
    updateDestination({
      ...dest,
      imageUrl: nextUrl,
      galleryUrls: Array.from(new Set([nextUrl, ...(dest.galleryUrls ?? [])])).slice(0, 12),
      updatedAt: new Date().toISOString(),
    });
    setBanner({ type: 'ok', text: `${td('Updated image for')} "${dest.name}".` });
    recordAdminHistory('Image', dest.name, 'Updated main photograph URL');
  };

  const handleSaveBackupRecord = async (
    entityType: 'destination' | 'attraction',
    entityId: string,
    entityName: string,
    originalUrl: string,
    overrideDraft?: { url: string; status: BackupStatus; attribution: string; license: string },
    silent = false,
  ) => {
    const key = `${entityType}:${entityId}`;
    const existing = backupByKey[key];
    const draft = overrideDraft ?? backupNotes[key];
    const backupUrl = (draft?.url ?? existing?.backupUrl ?? '').trim();
    const backupStatus: BackupStatus =
      draft?.status ?? existing?.backupStatus ?? inferBackupStatusFromUrl(originalUrl);
    const attribution = (draft?.attribution ?? existing?.attribution ?? '').trim();
    const license = (draft?.license ?? existing?.license ?? '').trim();

    setBackupSaveStates((prev) => ({ ...prev, [key]: 'saving' }));
    const res = await saveImageBackupAdmin(
      {
        id: `${entityType}-${entityId}`,
        entityType,
        entityId,
        entityName,
        originalUrl: originalUrl || '',
        backupUrl,
        attribution,
        license,
        backupStatus,
        notes: existing?.notes ?? '',
        updatedBy: user.uid,
      },
      user.uid,
    );
    if (res.ok && res.saved) {
      setBackups((prev) => {
        const filtered = prev.filter((b) => b.id !== res.saved!.id);
        return [res.saved!, ...filtered];
      });
      setBackupSaveStates((prev) => ({ ...prev, [key]: 'saved' }));
      if (!silent) {
        recordAdminHistory('Backup', entityName, `Saved backup status: ${backupStatus}`);
        setBanner({ type: 'ok', text: `${td('Backup record saved for')} "${entityName}".` });
      }
    } else {
      setBackupSaveStates((prev) => ({ ...prev, [key]: 'error' }));
      if (!silent) {
        setBanner({ type: 'err', text: res.error ?? td('Could not save backup record.') });
      }
    }
  };

  const scheduleBackupAutoSave = (
    dest: Destination,
    nextDraft: { url: string; status: BackupStatus; attribution: string; license: string },
    immediate = false,
  ) => {
    const key = `destination:${dest.id}`;
    setBackupNotes((prev) => ({ ...prev, [key]: nextDraft }));
    setBackupSaveStates((prev) => ({ ...prev, [key]: 'saving' }));
    const prevTimer = backupAutoSaveTimersRef.current[key];
    if (prevTimer) window.clearTimeout(prevTimer);
    if (immediate) {
      void handleSaveBackupRecord('destination', dest.id, dest.name, dest.imageUrl ?? '', nextDraft, true);
      return;
    }
    backupAutoSaveTimersRef.current[key] = window.setTimeout(() => {
      void handleSaveBackupRecord('destination', dest.id, dest.name, dest.imageUrl ?? '', nextDraft, true);
    }, 700);
  };

  const handleAutoSaveAllVisibleBackups = async () => {
    setBulkSavingBackups(true);
    const list = destinations.slice(0, 20);
    let savedCount = 0;
    for (const d of list) {
      const key = `destination:${d.id}`;
      const rec = backupByKey[key];
      const draft = backupNotes[key];
      const nextDraft = {
        url: (draft?.url ?? rec?.backupUrl ?? '').trim(),
        status: draft?.status ?? rec?.backupStatus ?? inferBackupStatusFromUrl(d.imageUrl),
        attribution: (draft?.attribution ?? rec?.attribution ?? '').trim(),
        license: (draft?.license ?? rec?.license ?? '').trim(),
      };
      await handleSaveBackupRecord('destination', d.id, d.name, d.imageUrl ?? '', nextDraft, true);
      savedCount += 1;
    }
    setBulkSavingBackups(false);
    setBanner({ type: 'ok', text: `${td('Auto-saved backup status for')} ${savedCount} ${td('destinations')}.` });
  };

  const handleRestoreBackupUrl = (dest: Destination, backupUrl: string) => {
    if (!isSafeImageAssetUrl(backupUrl)) {
      setBanner({ type: 'err', text: td('No valid backup URL available to restore.') });
      return;
    }
    updateDestination({ ...dest, imageUrl: backupUrl, updatedAt: new Date().toISOString() });
    setBanner({ type: 'ok', text: `${td('Restored backup image for')} "${dest.name}".` });
  };

  const NAV_ITEMS: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard; badge?: number }> = [
    { id: 'overview', label: td('Dashboard Overview'), icon: LayoutDashboard },
    { id: 'community-suggestions', label: td('Community Place Suggestions'), icon: Inbox, badge: pendingPlaceSuggestionsCount },
    { id: 'add-destination', label: form.id ? td('Edit Destination') : td('Add New Destination'), icon: Plus },
    { id: 'manage-destinations', label: td('Manage Destinations'), icon: Database },
    { id: 'manage-attractions', label: td('Manage Key Attractions'), icon: Sparkles },
    { id: 'locations', label: td('Location Management'), icon: MapPin },
    { id: 'images', label: td('Image Management'), icon: ImageIcon },
    { id: 'categories', label: td('Destination Categories'), icon: FolderTree },
    { id: 'backups', label: td('Image Backup Status'), icon: HardDrive },
  ];

  const activeLocaleData = form.translations[activeLocale] ?? {};
  const pendingSuggestions = suggestions.filter((s) => s.status === 'pending');

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-line pb-6 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold">
            <ShieldCheck className="h-4 w-4" />
            <span>{td('Verified Administrator Console')}</span>
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-semibold tracking-tight text-ink">
            {td('TravelMate AI Admin CMS')}
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            {td('Manage global destinations, linked key attractions with individual coordinates, photos, and backups.')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/dashboard?tab=settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-gold hover:bg-surface-muted"
          >
            <Pencil className="h-3.5 w-3.5 text-accent-text" />
            <span>{td('Edit Profile')}</span>
          </Link>
          {/* In-App Notifications Bell */}
          <div ref={notifWrapperRef} className="relative">
            <button
              type="button"
              data-testid="admin-notifications-btn"
              onClick={() => setNotifOpen((open) => !open)}
              aria-label={td('Admin notifications')}
              className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-surface text-ink transition-colors hover:border-gold hover:bg-surface-muted"
            >
              <Bell className="h-4 w-4" />
              {pendingPlaceSuggestionsCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 inline-flex min-w-4 h-4 items-center justify-center rounded-full bg-amber-600 px-1 text-[10px] font-bold text-white tabular-nums">
                  {pendingPlaceSuggestionsCount > 99 ? '99+' : pendingPlaceSuggestionsCount}
                </span>
              )}
            </button>
            {notifOpen && (
              <div
                data-testid="admin-notifications-panel"
                className="absolute right-0 z-40 mt-2 w-80 overflow-hidden rounded-xl border border-line bg-surface shadow-xl"
              >
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <span className="text-xs font-semibold text-ink">
                    {td('Notifications')}
                  </span>
                  <span className="rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-800 tabular-nums dark:text-amber-300">
                    {pendingPlaceSuggestionsCount} {td('pending')}
                  </span>
                </div>
                {pendingPlaceSuggestions.length === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-ink-muted">
                    {td('All caught up — no pending place suggestions.')}
                  </p>
                ) : (
                  <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                    {pendingPlaceSuggestions.slice(0, 6).map((item) => (
                      <li key={item.suggestionId}>
                        <button
                          type="button"
                          onClick={() => {
                            setSection('community-suggestions');
                            setNewSubmissionAlert(null);
                            setNotifOpen(false);
                          }}
                          className="block w-full px-4 py-3 text-left transition-colors hover:bg-surface-muted"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-xs font-semibold text-ink">
                              {item.placeName}
                            </span>
                            {(item.suggestedAttractions ?? []).length > 0 && (
                              <span className="shrink-0 text-[10px] text-gold">
                                +{item.suggestedAttractions.length} {td('spots')}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11px] text-ink-muted">
                            {[item.city, item.state].filter(Boolean).join(', ')}
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSection('community-suggestions');
                    setNewSubmissionAlert(null);
                    setNotifOpen(false);
                  }}
                  className="block w-full border-t border-line bg-canvas px-4 py-2 text-center text-xs font-semibold text-accent-text hover:bg-surface-muted"
                >
                  {td('Open Community Place Suggestions')}
                </button>
              </div>
            )}
          </div>
          <span className="rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink-muted">
            {user.email}
          </span>
          <button
            type="button"
            onClick={() => void reloadAdminData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
            {td('Sync')}
          </button>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <LogOut className="h-3.5 w-3.5" />
            {td('Log out')}
          </button>
        </div>
      </div>

      {newSubmissionAlert && (
        <div
          role="status"
          data-testid="new-submission-toast"
          className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gold/50 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100"
        >
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              <strong>{td('New place suggestion received:')}</strong> {newSubmissionAlert.placeName} ({newSubmissionAlert.city}, {newSubmissionAlert.state})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSection('community-suggestions');
                setNewSubmissionAlert(null);
              }}
              className="rounded-lg bg-amber-600 px-3 py-1 font-semibold text-white hover:bg-amber-700"
            >
              {td('Review now')}
            </button>
            <button
              type="button"
              onClick={() => setNewSubmissionAlert(null)}
              className="rounded-lg border border-amber-400/50 px-2 py-1 text-[11px] hover:bg-amber-100 dark:hover:bg-amber-900/40"
            >
              {td('Dismiss')}
            </button>
          </div>
        </div>
      )}

      {banner && (
        <div
          role="status"
          className={`mt-5 flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
            banner.type === 'ok'
              ? 'border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-rose-300/70 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200'
          }`}
        >
          {banner.type === 'ok' ? <CheckCircle2 className="h-4 w-4 shrink-0" /> : <AlertTriangle className="h-4 w-4 shrink-0" />}
          <span>{banner.text}</span>
        </div>
      )}

      {/* 8-Section Navigation Tabs */}
      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12">
        <nav className="lg:col-span-3" aria-label={td('Admin dashboard sections')}>
          <div className="flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0">
            {NAV_ITEMS.map(({ id, label, icon: Icon, badge }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'add-destination' && section !== 'add-destination') {
                      setForm(EMPTY_DEST_FORM);
                      setShowPreview(false);
                    }
                    setSection(id);
                    setBanner(null);
                  }}
                  className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-xs font-medium transition-colors lg:w-full ${
                    active
                      ? 'border-accent bg-accent text-white'
                      : 'border-line bg-surface text-ink-muted hover:border-gold/50 hover:text-ink'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="flex-1 truncate">{label}</span>
                  {badge !== undefined && badge > 0 && (
                    <span
                      className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        <div className="min-w-0 lg:col-span-9">
          {/* 1. DASHBOARD OVERVIEW */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                <div className="rounded-xl border border-line bg-surface p-5">
                  <div className="text-xs text-ink-muted">{td('Total destinations')}</div>
                  <div className="mt-2 font-display text-3xl font-semibold text-ink tabular-nums">
                    {destinations.length}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-surface p-5">
                  <div className="text-xs text-ink-muted">{td('Total attractions')}</div>
                  <div className="mt-2 font-display text-3xl font-semibold text-ink tabular-nums">
                    {attractions.length}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-surface p-5">
                  <div className="text-xs text-ink-muted">{td('Published')}</div>
                  <div className="mt-2 font-display text-3xl font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {publishedCount}
                  </div>
                </div>
                <div className="rounded-xl border border-line bg-surface p-5">
                  <div className="text-xs text-ink-muted">{td('Drafts')}</div>
                  <div className="mt-2 font-display text-3xl font-semibold text-ink-muted tabular-nums">
                    {draftCount}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSection('community-suggestions')}
                  className="rounded-xl border border-line bg-surface p-5 text-left transition-colors hover:border-amber-400/70"
                >
                  <div className="text-xs text-ink-muted">{td('Pending suggestions')}</div>
                  <div className={`mt-2 font-display text-3xl font-semibold tabular-nums ${pendingPlaceSuggestionsCount > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-ink-subtle'}`}>
                    {pendingPlaceSuggestionsCount}
                  </div>
                </button>
              </div>

              {pendingPlaceSuggestionsCount > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300/70 bg-amber-50 px-4 py-3 text-xs dark:border-amber-500/30 dark:bg-amber-950/40">
                  <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                    <Inbox className="h-4 w-4 shrink-0" />
                    <span>
                      <strong className="tabular-nums">{pendingPlaceSuggestionsCount}</strong>{' '}
                      {td('community place suggestion(s) awaiting admin verification.')}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('community-suggestions')}
                    className="rounded-lg bg-amber-600 px-3 py-1.5 font-medium text-white hover:bg-amber-700"
                  >
                    {td('Review queue')}
                  </button>
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setForm(EMPTY_DEST_FORM);
                    setSection('add-destination');
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  <Plus className="h-4 w-4" />
                  {td('Add New Destination')}
                </button>
                <button
                  type="button"
                  onClick={() => setSection('manage-attractions')}
                  className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-xs font-medium text-ink hover:bg-surface-muted"
                >
                  <Sparkles className="h-4 w-4 text-gold" />
                  {td('Add Key Attractions')}
                </button>
                <button
                  type="button"
                  onClick={() => setSection('backups')}
                  className="inline-flex items-center gap-2 rounded-lg border border-line bg-surface px-4 py-2.5 text-xs font-medium text-ink hover:bg-surface-muted"
                >
                  <HardDrive className="h-4 w-4 text-ink-muted" />
                  {td('View Image Backups')}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="rounded-xl border border-line bg-surface p-5">
                  <h2 className="font-display text-base font-semibold text-ink">
                    {td('Recently added destinations')}
                  </h2>
                  {recentlyAdded.length === 0 ? (
                    <p className="mt-3 text-xs text-ink-subtle">
                      {td('No newly added cloud destinations yet. Seed catalog holds 348 verified entries.')}
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-line">
                      {recentlyAdded.map((d) => {
                        const addedDate = d.createdAt ? new Date(d.createdAt) : null;
                        const addedLabel =
                          addedDate && !Number.isNaN(addedDate.getTime())
                            ? new Intl.DateTimeFormat('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              }).format(addedDate)
                            : td('Date unavailable');
                        return (
                          <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                            <div className="min-w-0">
                              <div className="truncate font-medium text-ink">{d.name}</div>
                              <div className="truncate text-[11px] text-ink-subtle">
                                {d.city}, {d.state}
                              </div>
                            </div>
                            <span className="shrink-0 rounded bg-surface-muted px-2 py-0.5 font-mono text-[10px] text-ink-muted tabular-nums">
                              {td('Added')}: {addedLabel}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>

                <div className="rounded-xl border border-line bg-surface p-5">
                  <h2 className="font-display text-base font-semibold text-ink">
                    {td('Recently updated destinations')}
                  </h2>
                  {recentlyUpdated.length === 0 ? (
                    <p className="mt-3 text-xs text-ink-subtle">
                      {td('Updates you save will appear here automatically.')}
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-line">
                      {recentlyUpdated.map((d) => {
                        const updDate = d.updatedAt ? new Date(d.updatedAt) : null;
                        const updLabel =
                          updDate && !Number.isNaN(updDate.getTime())
                            ? new Intl.DateTimeFormat('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              }).format(updDate)
                            : td('Date unavailable');
                        return (
                          <li key={d.id} className="flex items-center justify-between gap-3 py-2.5 text-xs">
                            <div className="min-w-0">
                              <div className="truncate font-medium text-ink">{d.name}</div>
                              <div className="font-mono text-[10px] text-ink-subtle tabular-nums">
                                {td('Changed on')}: {updLabel}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setForm(toFormState(d));
                                setSection('add-destination');
                              }}
                              className="shrink-0 font-medium text-accent-text hover:underline"
                            >
                              {td('Edit')}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </div>

              {/* History of Changes (Audit Log) */}
              <div className="rounded-xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <History className="h-4 w-4 text-gold" aria-hidden="true" />
                    <h2 className="font-display text-base font-semibold text-ink">
                      {td('History of changes')} ({changeHistory.length})
                    </h2>
                  </div>
                  {changeHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setChangeHistory([]);
                        try {
                          localStorage.removeItem('tm_admin_change_history_v1');
                        } catch {
                          // ignore
                        }
                      }}
                      className="text-xs text-ink-muted hover:text-rose-600"
                    >
                      {td('Clear history')}
                    </button>
                  )}
                </div>
                {changeHistory.length === 0 ? (
                  <p className="mt-3 text-xs text-ink-subtle">
                    {td('Every destination, attraction, image, or backup change you make will be logged here with exact date & time.')}
                  </p>
                ) : (
                  <ul className="mt-3 max-h-72 divide-y divide-line overflow-y-auto">
                    {changeHistory.map((item) => {
                      const dt = new Date(item.at);
                      const dtLabel = !Number.isNaN(dt.getTime())
                        ? new Intl.DateTimeFormat('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          }).format(dt)
                        : '';
                      return (
                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                  item.action === 'Deleted'
                                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                    : item.action === 'Added' || item.action === 'Publish'
                                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                }`}
                              >
                                {item.action}
                              </span>
                              <span className="font-semibold text-ink">{item.target}</span>
                              <span className="text-[11px] text-ink-muted">{item.detail}</span>
                            </div>
                            <div className="mt-0.5 text-[10px] text-ink-subtle">{item.actor}</div>
                          </div>
                          <span className="shrink-0 font-mono text-[10px] text-ink-subtle tabular-nums">
                            {dtLabel}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              {pendingSuggestions.length > 0 && (
                <div className="rounded-xl border border-line bg-surface p-5">
                  <h2 className="font-display text-base font-semibold text-ink">
                    {td('Community submissions awaiting review')} ({pendingSuggestions.length})
                  </h2>
                  <ul className="mt-3 divide-y divide-line">
                    {pendingSuggestions.map((s) => (
                      <li key={s.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <div className="text-sm font-semibold text-ink">{s.name}</div>
                          <div className="text-xs text-ink-muted">{s.city}, {s.state} · {getCategoryLabel(s.category)}</div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => approveSuggestion(s.id)}
                            className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                          >
                            {td('Approve')}
                          </button>
                          <button
                            type="button"
                            onClick={() => rejectSuggestion(s.id)}
                            className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink"
                          >
                            {td('Reject')}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}

          {/* COMMUNITY PLACE SUGGESTIONS */}
          {section === 'community-suggestions' && (
            <PlaceSuggestionsManager
              suggestions={placeSuggestions}
              destinations={destinations}
              adminUid={user.uid}
              loading={loadingCloud}
              onRefresh={() => void reloadAdminData()}
              onSuggestionsChange={setPlaceSuggestions}
              onPublishDestination={(dest) => {
                addDestination(dest);
                setSelectedAttrDestId(dest.id);
              }}
              onAttractionsCreated={(created) => {
                setAttractions((prev) => {
                  const createdIds = new Set(created.map((c) => c.id));
                  return [...created, ...prev.filter((a) => !createdIds.has(a.id))];
                });
              }}
              onBackupCreated={(record) => {
                setBackups((prev) => [record, ...prev.filter((b) => b.id !== record.id)]);
              }}
              onOpenDestinationEditor={(dest) => {
                setForm(toFormState(dest));
                setSection('add-destination');
              }}
              onOpenAttractionsForDest={(destId) => {
                setSelectedAttrDestId(destId);
                setSection('manage-attractions');
              }}
              onBanner={setBanner}
            />
          )}

          {/* 2. ADD / EDIT DESTINATION */}
          {section === 'add-destination' && (
            <form
              onSubmit={(e) => handleSaveDestination(e)}
              className="space-y-6 rounded-xl border border-line bg-surface p-6"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div>
                  <h2 className="font-display text-xl font-semibold text-ink">
                    {form.id ? td('Edit Destination') : td('Add New Destination')}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {td('Search any location in India or worldwide to auto-fill city, state, country, and coordinates.')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPreview((p) => !p)}
                  className="rounded-lg border border-line bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink hover:border-gold"
                >
                  {showPreview ? td('Hide preview') : td('Preview card')}
                </button>
              </div>

              {showPreview && (
                <div className="rounded-xl border border-gold/40 bg-canvas p-4">
                  <div className="text-[10px] font-semibold uppercase tracking-widest text-gold">
                    {td('Visitor preview')}
                  </div>
                  <div className="mt-2 flex flex-col gap-4 sm:flex-row">
                    <div className="h-32 w-full shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted sm:w-48">
                      {form.imageUrl && isSafeImageAssetUrl(form.imageUrl) ? (
                        <img src={form.imageUrl} alt={form.name} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-xs text-ink-subtle">
                          {td('No image')}
                        </div>
                      )}
                    </div>
                    <div>
                      <div className="text-xs text-ink-muted">
                        {form.city || 'City'} · {form.state || 'State'} · {getCategoryLabel(form.category)}
                      </div>
                      <h3 className="mt-1 font-display text-lg font-semibold text-ink">
                        {form.name || td('Destination name')}
                      </h3>
                      <p className="mt-1 text-xs text-ink-muted">
                        {form.shortDescription || td('Short description preview...')}
                      </p>
                      <div className="mt-2 text-[11px] font-mono text-ink-subtle">
                        {form.latitude.toFixed(4)}°, {form.longitude.toFixed(4)}° · {form.bestSeason}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <LocationPickerMap
                label="Easy destination location search & pin"
                value={{
                  placeName: form.name,
                  city: form.city,
                  district: form.district,
                  state: form.state,
                  country: form.country,
                  latitude: form.latitude,
                  longitude: form.longitude,
                  placeId: form.placeId,
                }}
                catalog={destinations}
                onChange={handleLocationPicked}
                heightClass="h-64"
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Destination name')} *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder={td('e.g., Tirupati, Araku Valley, Kyoto')}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Destination category')}</label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value as DestinationCategoryId })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  >
                    {DESTINATION_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>{td(cat.label)}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Country')}</label>
                  <input
                    type="text"
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('State / Union Territory')} *</label>
                  <input
                    type="text"
                    required
                    value={form.state}
                    onChange={(e) => setForm({ ...form, state: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('City / Town')} *</label>
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('District')}</label>
                  <input
                    type="text"
                    value={form.district}
                    onChange={(e) => setForm({ ...form, district: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Region')}</label>
                  <select
                    value={form.region}
                    onChange={(e) => setForm({ ...form, region: e.target.value as Destination['region'] })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  >
                    {REGION_OPTIONS.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Travel type')}</label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm({ ...form, type: e.target.value as DestinationType })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  >
                    {TYPE_OPTIONS.map((tOpt) => (
                      <option key={tOpt} value={tOpt}>{tOpt}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Short description')} *</label>
                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={form.shortDescription}
                    onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Full description')} *</label>
                  <textarea
                    rows={4}
                    required
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Best visiting season')}</label>
                  <input
                    type="text"
                    value={form.bestSeason}
                    onChange={(e) => setForm({ ...form, bestSeason: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Suggested duration')}</label>
                  <input
                    type="text"
                    value={form.idealDuration}
                    onChange={(e) => setForm({ ...form, idealDuration: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <label className="block text-xs font-medium text-ink-muted">{td('Main photograph URL (https:// or /...)')}</label>
                    <button
                      type="button"
                      disabled={findingPhoto}
                      onClick={() => void handleAutoFindPhoto()}
                      className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-text hover:bg-accent/20 disabled:opacity-60"
                    >
                      {findingPhoto ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
                      <span>{findingPhoto ? td('Finding…') : td('Auto-find HD photo')}</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={form.imageUrl}
                    onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                    placeholder="https://..."
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Official source label')}</label>
                  <input
                    type="text"
                    value={form.officialSourceLabel}
                    onChange={(e) => setForm({ ...form, officialSourceLabel: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Additional gallery URLs (one per line)')}</label>
                  <textarea
                    rows={3}
                    value={form.galleryText}
                    onChange={(e) => setForm({ ...form, galleryText: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Travel tips (one per line)')}</label>
                  <textarea
                    rows={3}
                    value={form.travelTipsText}
                    onChange={(e) => setForm({ ...form, travelTipsText: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Hours & visiting note')}</label>
                  <input
                    type="text"
                    value={form.openingNote}
                    onChange={(e) => setForm({ ...form, openingNote: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Entry fee note')}</label>
                  <input
                    type="text"
                    value={form.entryFeeNote}
                    onChange={(e) => setForm({ ...form, entryFeeNote: e.target.value })}
                    className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
                    className="rounded accent-accent"
                  />
                  {td('Featured on Home')}
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={form.isTrending}
                    onChange={(e) => setForm({ ...form, isTrending: e.target.checked })}
                    className="rounded accent-accent"
                  />
                  {td('Trending')}
                </label>
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={form.isHiddenGem}
                    onChange={(e) => setForm({ ...form, isHiddenGem: e.target.checked })}
                    className="rounded accent-accent"
                  />
                  {td('Hidden gem')}
                </label>
              </div>

              {/* Optional Multilingual Overrides */}
              <div className="rounded-lg border border-line bg-surface-muted/40 p-3.5">
                <button
                  type="button"
                  onClick={() => setShowTranslations((p) => !p)}
                  className="flex w-full items-center justify-between text-xs font-semibold text-ink"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Globe2 className="h-4 w-4 text-accent-text" />
                    {td('Verified multilingual translations (optional)')}
                  </span>
                  <span className="text-ink-subtle">{showTranslations ? td('Hide') : td('Expand')}</span>
                </button>
                {showTranslations && (
                  <div className="mt-3 space-y-3 border-t border-line pt-3">
                    <select
                      value={activeLocale}
                      onChange={(e) => setActiveLocale(e.target.value)}
                      className="rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs text-ink"
                    >
                      {QUICK_LOCALES.map((loc) => (
                        <option key={loc.code} value={loc.code}>{loc.label}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={activeLocaleData.name ?? ''}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          translations: {
                            ...prev.translations,
                            [activeLocale]: { ...prev.translations[activeLocale], name: e.target.value },
                          },
                        }))
                      }
                      placeholder={`${td('Localized name')} (${activeLocale})`}
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                    />
                    <input
                      type="text"
                      value={activeLocaleData.shortDescription ?? ''}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          translations: {
                            ...prev.translations,
                            [activeLocale]: { ...prev.translations[activeLocale], shortDescription: e.target.value },
                          },
                        }))
                      }
                      placeholder={`${td('Localized short description')} (${activeLocale})`}
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                    />
                    <textarea
                      rows={2}
                      value={activeLocaleData.description ?? ''}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          translations: {
                            ...prev.translations,
                            [activeLocale]: { ...prev.translations[activeLocale], description: e.target.value },
                          },
                        }))
                      }
                      placeholder={`${td('Localized full description')} (${activeLocale})`}
                      className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line pt-4">
                <button
                  type="button"
                  onClick={(e) => handleSaveDestination(e, 'draft')}
                  className="rounded-lg border border-line bg-surface-muted px-4 py-2 text-xs font-medium text-ink hover:border-gold"
                >
                  {td('Save as Draft')}
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-accent px-5 py-2 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  {form.id ? td('Save & Publish Changes') : td('Publish Destination')}
                </button>
              </div>
            </form>
          )}

          {/* 3. MANAGE DESTINATIONS */}
          {section === 'manage-destinations' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-3">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={td('Search name, city, state, country...')}
                    className="w-full rounded-lg border border-line bg-canvas py-2 pr-3 pl-9 text-xs text-ink"
                  />
                </div>
                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as DestinationCategoryId | 'all')}
                  className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                >
                  <option value="all">{td('All categories')}</option>
                  {DESTINATION_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>{td(c.label)}</option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | ContentStatus)}
                  className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink"
                >
                  <option value="all">{td('All statuses')}</option>
                  <option value="published">{td('Published')}</option>
                  <option value="draft">{td('Draft')}</option>
                </select>
              </div>

              <div className="rounded-xl border border-line bg-surface">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
                  <span className="text-xs font-semibold text-ink">
                    {td('Showing')} {filteredDestinations.length} / {destinations.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      resetCatalog();
                      setBanner({ type: 'ok', text: td('Local catalog reset to 348 verified seed entries.') });
                    }}
                    className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-ink"
                  >
                    <RotateCcw className="h-3 w-3" />
                    {td('Reset seed cache')}
                  </button>
                </div>

                <ul className="max-h-[600px] divide-y divide-line overflow-y-auto">
                  {filteredDestinations.slice(0, 80).map((dest) => {
                    const st = dest.status ?? 'published';
                    const savedCount = attractionCountsByDest[dest.id] ?? 0;
                    const builtInNames = new Set(
                      (Array.isArray(dest.attractions) ? dest.attractions : [])
                        .filter((n): n is string => typeof n === 'string')
                        .map((n) => n.toLowerCase().trim())
                        .filter(Boolean),
                    );
                    const attrCount = Math.max(savedCount, builtInNames.size);
                    return (
                      <li key={dest.id} className="flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedAttrDestId(dest.id);
                                setSection('manage-attractions');
                              }}
                              title={td('Click to view & edit all key attractions for this destination')}
                              className="truncate text-left font-display text-sm font-semibold text-ink hover:text-accent-text hover:underline"
                            >
                              {dest.name}
                            </button>
                            <Link
                              to={`/destinations/${dest.slug}`}
                              title={td('Open public destination page')}
                              className="text-[11px] text-ink-subtle hover:text-accent-text"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Link>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                st === 'published'
                                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              {st}
                            </span>
                            {attrCount > 0 && (
                              <span className="text-[11px] text-gold font-medium">
                                {attrCount} {td('key attractions')}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-xs text-ink-muted">
                            {dest.city}, {dest.state}, {dest.country} · {getCategoryLabel(dest.category)}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedAttrDestId(dest.id);
                              setSection('manage-attractions');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface-muted px-2.5 py-1.5 text-[11px] font-medium text-ink hover:border-gold"
                          >
                            <Sparkles className="h-3 w-3 text-gold" />
                            {td('Attractions')}
                          </button>
                          <button
                            type="button"
                            onClick={() => toggleFeatured(dest.id)}
                            aria-label={td('Toggle featured')}
                            className={`rounded-lg border p-1.5 ${
                              dest.isFeatured
                                ? 'border-gold bg-gold/15 text-gold'
                                : 'border-line text-ink-subtle hover:text-ink'
                            }`}
                          >
                            <Star className={`h-3.5 w-3.5 ${dest.isFeatured ? 'fill-current' : ''}`} />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateDestination({
                                ...dest,
                                status: st === 'published' ? 'draft' : 'published',
                                updatedAt: new Date().toISOString(),
                              })
                            }
                            aria-label={st === 'published' ? td('Unpublish') : td('Publish')}
                            className="rounded-lg border border-line p-1.5 text-ink-muted hover:text-ink"
                          >
                            {st === 'published' ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setForm(toFormState(dest));
                              setSection('add-destination');
                            }}
                            aria-label={td('Edit')}
                            className="rounded-lg border border-line p-1.5 text-ink-muted hover:text-ink"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(dest)}
                            aria-label={td('Delete')}
                            className="rounded-lg border border-line p-1.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}

          {/* 4. MANAGE KEY ATTRACTIONS */}
          {section === 'manage-attractions' && (
            <AttractionManager
              destinations={destinations}
              selectedDestinationId={selectedAttrDestId || destinations[0]?.id || ''}
              onSelectDestinationId={setSelectedAttrDestId}
              attractions={attractions}
              onAttractionsChange={setAttractions}
              adminUid={user.uid}
            />
          )}

          {/* 5. LOCATION MANAGEMENT */}
          {section === 'locations' && (
            <div className="space-y-4 rounded-xl border border-line bg-surface p-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">{td('Location Management Overview')}</h2>
                <p className="text-xs text-ink-muted">
                  {td('Inspect verified coordinates for destinations (green) and linked key attractions (gold).')}
                </p>
              </div>
              {mapsApiKey ? (
                <div className="h-[460px] w-full overflow-hidden rounded-xl border border-line">
                  <APIProvider apiKey={mapsApiKey} language={languageCode}>
                    <GoogleMap
                      mapId="DEMO_MAP_ID"
                      internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                      defaultCenter={{ lat: 17.385, lng: 78.4867 }}
                      defaultZoom={5}
                      colorScheme={resolvedTheme === 'dark' ? 'DARK' : 'LIGHT'}
                      gestureHandling="greedy"
                      style={{ width: '100%', height: '100%' }}
                    >
                      {destinations.slice(0, 80).map((d) => (
                        <AdvancedMarker
                          key={`d-${d.id}`}
                          position={{ lat: d.latitude, lng: d.longitude }}
                          title={d.name}
                          onClick={() =>
                            setSelectedMapPin({
                              kind: 'destination',
                              id: d.id,
                              name: d.name,
                              subtitle: `${d.city}, ${d.state}`,
                              lat: d.latitude,
                              lng: d.longitude,
                            })
                          }
                        >
                          <div className="h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-600 shadow" />
                        </AdvancedMarker>
                      ))}
                      {attractions.map((a) => (
                        <AdvancedMarker
                          key={`a-${a.id}`}
                          position={{ lat: a.latitude, lng: a.longitude }}
                          title={a.name}
                          onClick={() =>
                            setSelectedMapPin({
                              kind: 'attraction',
                              id: a.id,
                              name: a.name,
                              subtitle: a.locationName || a.city,
                              lat: a.latitude,
                              lng: a.longitude,
                            })
                          }
                        >
                          <div className="h-3.5 w-3.5 rounded-full border-2 border-white bg-amber-500 shadow" />
                        </AdvancedMarker>
                      ))}
                      {selectedMapPin && (
                        <InfoWindow
                          position={{ lat: selectedMapPin.lat, lng: selectedMapPin.lng }}
                          onCloseClick={() => setSelectedMapPin(null)}
                        >
                          <div className="p-1 text-slate-900">
                            <div className="text-[10px] font-semibold uppercase tracking-wide text-emerald-800">
                              {selectedMapPin.kind}
                            </div>
                            <div className="text-sm font-bold">{selectedMapPin.name}</div>
                            <div className="text-xs text-slate-600">{selectedMapPin.subtitle}</div>
                            <div className="mt-1 font-mono text-[10px] text-slate-500">
                              {selectedMapPin.lat.toFixed(5)}°, {selectedMapPin.lng.toFixed(5)}°
                            </div>
                          </div>
                        </InfoWindow>
                      )}
                    </GoogleMap>
                  </APIProvider>
                </div>
              ) : (
                <FreeInteractiveMap
                  center={{ lat: 20.5937, lng: 78.9629 }}
                  zoom={5}
                  markers={adminOverviewMarkers}
                  fitBoundsKey={`${destinations.length}:${attractions.length}`}
                  className="h-[460px] w-full"
                  ariaLabel={td('All destinations and linked key attractions map')}
                />
              )}
              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                  {td('Main Destinations')} ({destinations.length})
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  {td('Linked Key Attractions')} ({attractions.length})
                </span>
              </div>
            </div>
          )}

          {/* 6. IMAGE MANAGEMENT */}
          {section === 'images' && (
            <div className="space-y-4 rounded-xl border border-line bg-surface p-5">
              <div>
                <h2 className="font-display text-lg font-semibold text-ink">{td('Image Management')}</h2>
                <p className="text-xs text-ink-muted">
                  {td('Review and update main HD photograph URLs (https:// or local /assets/...). Raw base64 images are blocked to keep Firestore documents fast and under 1 MB.')}
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {destinations.slice(0, 24).map((d) => (
                  <div key={d.id} className="space-y-2.5 rounded-xl border border-line bg-canvas p-3.5">
                    <div className="flex items-center gap-3">
                      <div className="h-16 w-24 shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted">
                        {d.imageUrl ? (
                          <img src={d.imageUrl} alt={d.name} className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="flex h-full items-center justify-center text-[10px] text-ink-subtle">
                            {td('Auto')}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-ink">{d.name}</div>
                        <div className="truncate text-xs text-ink-subtle">{d.city}, {d.state}</div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={imageEdits[d.id] ?? d.imageUrl ?? ''}
                        onChange={(e) => setImageEdits((prev) => ({ ...prev, [d.id]: e.target.value }))}
                        placeholder="https://..."
                        className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveImageOverride(d)}
                        className="shrink-0 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                      >
                        {td('Save')}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. DESTINATION CATEGORIES */}
          {section === 'categories' && (
            <div className="rounded-xl border border-line bg-surface p-5">
              <h2 className="font-display text-lg font-semibold text-ink">{td('Destination Categories')}</h2>
              <p className="mt-1 text-xs text-ink-muted">
                {td('Distribution of catalog destinations and linked key attractions across all 17 categories.')}
              </p>
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {DESTINATION_CATEGORIES.map((cat) => {
                  const counts = categoryCounts[cat.id] ?? { destinations: 0, attractions: 0 };
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        setCategoryFilter(cat.id);
                        setSection('manage-destinations');
                      }}
                      className="rounded-xl border border-line bg-canvas p-4 text-left transition-colors hover:border-gold/60"
                    >
                      <div className="font-display text-sm font-semibold text-ink">{td(cat.label)}</div>
                      <div className="mt-1.5 text-xs text-ink-muted tabular-nums">
                        {counts.destinations} {td('destinations')} · {counts.attractions} {td('attractions')}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 8. IMAGE BACKUP STATUS */}
          {section === 'backups' && (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                {[
                  { label: td('Backed up'), value: backupSummary.backedUp, cls: 'text-emerald-600 dark:text-emerald-400' },
                  { label: td('Pending'), value: backupSummary.pending, cls: 'text-amber-600 dark:text-amber-400' },
                  { label: td('External'), value: backupSummary.external, cls: 'text-sky-600 dark:text-sky-400' },
                  { label: td('Missing'), value: backupSummary.missing, cls: 'text-ink-muted' },
                  { label: td('Broken'), value: backupSummary.broken, cls: 'text-rose-600 dark:text-rose-400' },
                ].map((stat) => (
                  <div key={stat.label} className="rounded-xl border border-line bg-surface p-4">
                    <div className="text-[11px] text-ink-muted">{stat.label}</div>
                    <div className={`mt-1 font-display text-2xl font-semibold tabular-nums ${stat.cls}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-line bg-surface p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-ink">
                      {td('Track & restore image backups')}
                    </h2>
                    <p className="mt-1 text-xs text-ink-muted">
                      {td('Auto-save is enabled: changing status saves immediately, and editing URL or attribution saves automatically after you pause typing.')}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={bulkSavingBackups}
                    onClick={() => void handleAutoSaveAllVisibleBackups()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-white hover:bg-accent-hover disabled:opacity-60"
                  >
                    {bulkSavingBackups ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    <span>{bulkSavingBackups ? td('Auto-saving…') : td('Auto-save all visible')}</span>
                  </button>
                </div>

                <div className="mt-4 space-y-3">
                  {destinations.slice(0, 20).map((d) => {
                    const key = `destination:${d.id}`;
                    const rec = backupByKey[key];
                    const draft = backupNotes[key];
                    const currentStatus: BackupStatus =
                      draft?.status ?? rec?.backupStatus ?? inferBackupStatusFromUrl(d.imageUrl);
                    const currentBackupUrl = draft?.url ?? rec?.backupUrl ?? '';
                    const currentAttribution = draft?.attribution ?? rec?.attribution ?? '';
                    const currentLicense = draft?.license ?? rec?.license ?? '';
                    const saveState = backupSaveStates[key];
                    return (
                      <div key={key} className="space-y-2 rounded-lg border border-line bg-canvas p-3.5 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-ink">{d.name}</span>
                            {saveState === 'saving' && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-600 dark:text-amber-300">
                                <Loader2 className="h-3 w-3 animate-spin" />
                                {td('Saving…')}
                              </span>
                            )}
                            {saveState === 'saved' && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                                <CheckCircle2 className="h-3 w-3" />
                                {td('Auto-saved')}
                              </span>
                            )}
                            {saveState === 'error' && (
                              <span className="text-[10px] font-medium text-rose-600 dark:text-rose-400">
                                {td('Save failed')}
                              </span>
                            )}
                          </div>
                          <select
                            value={currentStatus}
                            onChange={(e) =>
                              scheduleBackupAutoSave(
                                d,
                                {
                                  url: currentBackupUrl,
                                  status: e.target.value as BackupStatus,
                                  attribution: currentAttribution,
                                  license: currentLicense,
                                },
                                true,
                              )
                            }
                            className="rounded border border-line bg-surface px-2 py-1 text-[11px] text-ink"
                          >
                            <option value="backed_up">backed_up</option>
                            <option value="pending">pending</option>
                            <option value="external">external</option>
                            <option value="missing">missing</option>
                            <option value="broken">broken</option>
                          </select>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <input
                            type="text"
                            value={currentBackupUrl}
                            onChange={(e) =>
                              scheduleBackupAutoSave(d, {
                                url: e.target.value,
                                status: currentStatus,
                                attribution: currentAttribution,
                                license: currentLicense,
                              })
                            }
                            placeholder={td('Backup URL (https:// or /...)')}
                            className="rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                          />
                          <input
                            type="text"
                            value={currentAttribution}
                            onChange={(e) =>
                              scheduleBackupAutoSave(d, {
                                url: currentBackupUrl,
                                status: currentStatus,
                                attribution: e.target.value,
                                license: currentLicense,
                              })
                            }
                            placeholder={td('Attribution / photographer')}
                            className="rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => void handleSaveBackupRecord('destination', d.id, d.name, d.imageUrl ?? '')}
                              className="flex-1 rounded bg-accent px-2.5 py-1.5 font-medium text-white hover:bg-accent-hover"
                            >
                              {td('Save')}
                            </button>
                            {currentBackupUrl && (
                              <button
                                type="button"
                                onClick={() => handleRestoreBackupUrl(d, currentBackupUrl)}
                                className="rounded border border-line bg-surface px-2.5 py-1.5 font-medium text-ink hover:border-gold"
                              >
                                {td('Restore')}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal with Linked Attractions Options */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl">
            <h3 className="font-display text-lg font-semibold text-ink">
              {td('Delete destination?')}
            </h3>
            <p className="mt-2 text-sm text-ink-muted">
              <span className="font-medium text-ink">{deleteTarget.name}</span>{' '}
              {td('has')} <span className="font-semibold text-gold">{attractionCountsByDest[deleteTarget.id] ?? 0}</span>{' '}
              {td('linked key attractions. Choose what to do before deleting:')}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              {(attractionCountsByDest[deleteTarget.id] ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => void handleConfirmDeleteDestination('detach')}
                  className="rounded-lg border border-amber-400/60 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-900 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {td('Delete destination & keep attractions as drafts')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleConfirmDeleteDestination('cascade')}
                className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800"
              >
                {(attractionCountsByDest[deleteTarget.id] ?? 0) > 0
                  ? td('Delete destination AND linked attractions')
                  : td('Confirm delete destination')}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteDestination('cancel')}
                className="rounded-lg border border-line bg-surface px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
              >
                {td('Cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
