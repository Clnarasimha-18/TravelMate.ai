import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CopyCheck,
  ExternalLink,
  Image as ImageIcon,
  Mail,
  MapPin,
  MessageCircle,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { auth } from '../../lib/firebase';
import { DESTINATION_CATEGORIES } from '../../config/appConfig';
import type {
  Attraction,
  Destination,
  DestinationCategoryId,
  ImageBackupRecord,
  PlaceSuggestion,
  PlaceSuggestionStatus,
} from '../../types/domain';
import { useLanguage } from '../i18n/LanguageContext';
import { LocationPickerMap, type PickedLocation } from './LocationPickerMap';
import {
  buildAttractionsFromSuggestion,
  buildDestinationFromSuggestion,
  computeSuggestionStats,
  filterPlaceSuggestions,
  findDuplicateDestinations,
  formatWhatsAppSuggestionMessage,
  haversineDistanceKm,
  isSafeExternalHttpsUrl,
} from '../suggestions/placeSuggestionsLogic';
import {
  deletePlaceSuggestionAdmin,
  reviewPlaceSuggestionAdmin,
} from '../suggestions/placeSuggestionsService';
import { saveAttractionAdmin, saveImageBackupAdmin } from '../attractions/attractionsService';
import { isSafeImageAssetUrl } from '../attractions/attractionsLogic';

interface PlaceSuggestionsManagerProps {
  suggestions: PlaceSuggestion[];
  destinations: Destination[];
  adminUid: string;
  loading: boolean;
  onRefresh: () => void;
  onSuggestionsChange: (next: PlaceSuggestion[]) => void;
  onPublishDestination: (dest: Destination) => void;
  onAttractionsCreated?: (created: Attraction[]) => void;
  onBackupCreated?: (record: ImageBackupRecord) => void;
  onOpenDestinationEditor: (dest: Destination) => void;
  onOpenAttractionsForDest: (destId: string) => void;
  onBanner: (banner: { type: 'ok' | 'err'; text: string }) => void;
}

const STATUS_BADGE: Record<PlaceSuggestionStatus, string> = {
  pending: 'border-amber-300/70 bg-amber-50 text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200',
  approved: 'border-emerald-300/70 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-200',
  rejected: 'border-rose-300/70 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-200',
  duplicate: 'border-slate-300/70 bg-slate-100 text-slate-800 dark:border-slate-500/30 dark:bg-slate-900/60 dark:text-slate-200',
};

export function PlaceSuggestionsManager({
  suggestions,
  destinations,
  adminUid,
  loading,
  onRefresh,
  onSuggestionsChange,
  onPublishDestination,
  onAttractionsCreated,
  onBackupCreated,
  onOpenDestinationEditor,
  onOpenAttractionsForDest,
  onBanner,
}: PlaceSuggestionsManagerProps) {
  const { td, translateCategoryShort, formatDate } = useLanguage();

  const [statusFilter, setStatusFilter] = useState<PlaceSuggestionStatus | 'all'>('pending');
  const [categoryFilter, setCategoryFilter] = useState<DestinationCategoryId | 'all'>('all');
  const [stateFilter, setStateFilter] = useState('all');
  const [cityFilter, setCityFilter] = useState('all');
  const [query, setQuery] = useState('');

  const [editing, setEditing] = useState<PlaceSuggestion | null>(null);
  const [editNotes, setEditNotes] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [approveConfirm, setApproveConfirm] = useState<PlaceSuggestion | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [lastPublished, setLastPublished] = useState<Destination | null>(null);
  const [waStatus, setWaStatus] = useState<{
    configured: boolean;
    provider: string;
    mode: 'in-app' | 'in-app+whatsapp';
    callmebotStatus: 'active' | 'optional-unconfigured';
    metaCloudEnabled: boolean;
    twilioEnabled: boolean;
  } | null>(null);
  const [waTesting, setWaTesting] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/api/notify/whatsapp-status')
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          data: {
            configured: boolean;
            provider: string;
            mode: 'in-app' | 'in-app+whatsapp';
            callmebotStatus: 'active' | 'optional-unconfigured';
            metaCloudEnabled: boolean;
            twilioEnabled: boolean;
          } | null,
        ) => {
          if (active && data) setWaStatus(data);
        },
      )
      .catch(() => {
        // Ignore transient status fetch failure
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSendTestWhatsApp = async () => {
    setWaTesting(true);
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (!idToken) {
        onBanner({ type: 'err', text: td('Please sign in again as Admin to send a test alert.') });
        return;
      }
      const resp = await fetch('/api/notify/whatsapp-test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
      });
      const data = (await resp.json()) as { sent?: boolean; error?: string };
      if (resp.ok && data.sent) {
        onBanner({ type: 'ok', text: td('Test WhatsApp notification sent! Check your WhatsApp.') });
      } else {
        onBanner({ type: 'err', text: data.error ?? td('Could not send WhatsApp test alert.') });
      }
    } catch {
      onBanner({ type: 'err', text: td('Could not reach the WhatsApp notification service.') });
    } finally {
      setWaTesting(false);
    }
  };

  const stats = useMemo(() => computeSuggestionStats(suggestions), [suggestions]);

  const states = useMemo(
    () => Array.from(new Set(suggestions.map((s) => s.state).filter(Boolean))).sort(),
    [suggestions],
  );

  const cities = useMemo(() => {
    const scoped =
      stateFilter === 'all' ? suggestions : suggestions.filter((s) => s.state === stateFilter);
    return Array.from(
      new Set(scoped.flatMap((s) => [s.city, s.district]).filter(Boolean)),
    ).sort();
  }, [suggestions, stateFilter]);

  const filtered = useMemo(
    () =>
      filterPlaceSuggestions(suggestions, {
        status: statusFilter,
        category: categoryFilter,
        state: stateFilter,
        city: cityFilter,
        query,
      }),
    [suggestions, statusFilter, categoryFilter, stateFilter, cityFilter, query],
  );

  const duplicatesById = useMemo(() => {
    const map: Record<string, ReturnType<typeof findDuplicateDestinations>> = {};
    for (const item of suggestions) {
      map[item.suggestionId] = findDuplicateDestinations(item, destinations);
    }
    return map;
  }, [suggestions, destinations]);

  const existingDestIds = useMemo(() => new Set(destinations.map((d) => d.id)), [destinations]);

  const updateLocal = (saved: PlaceSuggestion) => {
    onSuggestionsChange(
      suggestions.map((s) => (s.suggestionId === saved.suggestionId ? saved : s)),
    );
  };

  const handleOpenEdit = (item: PlaceSuggestion) => {
    setEditing({ ...item });
    setEditNotes(item.adminNotes ?? '');
  };

  const handleSaveEdit = async (andApprove = false) => {
    if (!editing) return;
    if (editing.placeName.trim().length < 2 || editing.city.trim().length < 2 || editing.state.trim().length < 2) {
      onBanner({ type: 'err', text: td('Place name, city, and state are required.') });
      return;
    }
    if (editing.mapLink.trim() && !isSafeExternalHttpsUrl(editing.mapLink)) {
      onBanner({ type: 'err', text: td('Map link must start with https://.') });
      return;
    }
    if (editing.submittedImageReference.trim() && !isSafeExternalHttpsUrl(editing.submittedImageReference)) {
      onBanner({ type: 'err', text: td('Image URL must start with https://.') });
      return;
    }

    if (andApprove) {
      const updatedCandidate = { ...editing, adminNotes: editNotes };
      setEditing(null);
      setApproveConfirm(updatedCandidate);
      return;
    }

    setBusyId(editing.suggestionId);
    const res = await reviewPlaceSuggestionAdmin(
      editing,
      {
        status: editing.status,
        adminNotes: editNotes,
        placeName: editing.placeName,
        category: editing.category,
        description: editing.description,
        whyAdd: editing.whyAdd,
        country: editing.country,
        state: editing.state,
        district: editing.district,
        city: editing.city,
        locationName: editing.locationName,
        latitude: editing.latitude,
        longitude: editing.longitude,
        mapLink: editing.mapLink,
        submittedImageReference: editing.submittedImageReference,
        suggestedAttractions: editing.suggestedAttractions,
      },
      adminUid,
    );
    setBusyId(null);

    if (res.ok && res.saved) {
      updateLocal(res.saved);
      setEditing(null);
      onBanner({ type: 'ok', text: `${td('Saved changes for')} "${res.saved.placeName}".` });
    } else {
      onBanner({ type: 'err', text: res.error ?? td('Could not update suggestion.') });
    }
  };

  const handleConfirmPublish = async (item: PlaceSuggestion, publishStatus: 'published' | 'draft') => {
    setBusyId(item.suggestionId);
    const newDest = buildDestinationFromSuggestion(item, adminUid, {
      status: publishStatus,
      existingIds: existingDestIds,
    });

    onPublishDestination(newDest);

    if (newDest.imageUrl && isSafeImageAssetUrl(newDest.imageUrl)) {
      const backupRes = await saveImageBackupAdmin(
        {
          id: `destination-${newDest.id}`,
          entityType: 'destination',
          entityId: newDest.id,
          entityName: newDest.name,
          originalUrl: newDest.imageUrl,
          backupUrl: '',
          attribution: `Community submission ${item.suggestionId}`,
          license: 'Pending admin verification',
          backupStatus: 'external',
          notes: `Submitted via Community Missing Places (${item.suggestionId}).`,
          updatedBy: adminUid,
        },
        adminUid,
      );
      if (backupRes.ok && backupRes.saved && onBackupCreated) {
        onBackupCreated(backupRes.saved);
      }
    }

    // Automatically publish any visitor-suggested key attractions linked to the new destination
    const attractionsToCreate = buildAttractionsFromSuggestion(item, newDest.id, adminUid, {
      status: publishStatus,
    });
    const savedAttractions: Attraction[] = [];
    for (const attr of attractionsToCreate) {
      const attrRes = await saveAttractionAdmin(attr, adminUid, true);
      if (attrRes.ok && attrRes.saved) {
        savedAttractions.push(attrRes.saved);
      }
    }
    if (savedAttractions.length > 0 && onAttractionsCreated) {
      onAttractionsCreated(savedAttractions);
    }

    const res = await reviewPlaceSuggestionAdmin(
      item,
      {
        status: 'approved',
        publishedDestinationId: newDest.id,
        adminNotes:
          item.adminNotes ||
          `${publishStatus === 'published' ? 'Published' : 'Saved as draft'} as ${newDest.id}${savedAttractions.length > 0 ? ` with ${savedAttractions.length} linked attraction(s)` : ''}.`,
        placeName: item.placeName,
        category: item.category,
        description: item.description,
        whyAdd: item.whyAdd,
        country: item.country,
        state: item.state,
        district: item.district,
        city: item.city,
        locationName: item.locationName,
        latitude: item.latitude,
        longitude: item.longitude,
        mapLink: item.mapLink,
        submittedImageReference: item.submittedImageReference,
        suggestedAttractions: item.suggestedAttractions,
      },
      adminUid,
    );
    setBusyId(null);
    setApproveConfirm(null);

    if (res.ok && res.saved) {
      updateLocal(res.saved);
      setLastPublished(newDest);
      const attrSuffix =
        savedAttractions.length > 0
          ? ` ${td('Included')} ${savedAttractions.length} ${td('linked key attraction(s).')}`
          : '';
      onBanner({
        type: 'ok',
        text:
          publishStatus === 'published'
            ? `${td('Approved & published')} "${newDest.name}".${attrSuffix}`
            : `${td('Approved as draft')} "${newDest.name}".${attrSuffix}`,
      });
    } else {
      onBanner({ type: 'err', text: res.error ?? td('Destination created, but status update failed.') });
    }
  };

  const handleQuickStatus = async (
    item: PlaceSuggestion,
    status: 'rejected' | 'duplicate' | 'pending',
    note?: string,
  ) => {
    setBusyId(item.suggestionId);
    const res = await reviewPlaceSuggestionAdmin(
      item,
      {
        status,
        adminNotes: note ?? item.adminNotes,
      },
      adminUid,
    );
    setBusyId(null);
    if (res.ok && res.saved) {
      updateLocal(res.saved);
      onBanner({ type: 'ok', text: `${td('Marked')} "${item.placeName}" ${td('as')} ${td(status)}.` });
    } else {
      onBanner({ type: 'err', text: res.error ?? td('Failed to update suggestion status.') });
    }
  };

  const handleDelete = async (suggestionId: string) => {
    setBusyId(suggestionId);
    const res = await deletePlaceSuggestionAdmin(suggestionId);
    setBusyId(null);
    setDeleteConfirmId(null);
    if (res.ok) {
      onSuggestionsChange(suggestions.filter((s) => s.suggestionId !== suggestionId));
      onBanner({ type: 'ok', text: td('Submission removed.') });
    } else {
      onBanner({ type: 'err', text: res.error ?? td('Could not delete submission.') });
    }
  };

  return (
    <div className="space-y-5">
      {/* Header + Refresh */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-ink">
            {td('Community Place Suggestions')}
          </h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            {td('Verify visitor-submitted places, check for duplicates, edit coordinates, and publish approved entries.')}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {td('Refresh queue')}
        </button>
      </div>

      {/* Notification Mode Status (In-App Active; WhatsApp Optional) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300/60 bg-emerald-50 p-3.5 text-xs text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/35 dark:text-emerald-200">
        <div className="flex min-w-0 items-start gap-2.5">
          <MessageCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold">
              {waStatus?.configured
                ? `${td('In-app notifications + optional WhatsApp alerts active')} (${waStatus.provider})`
                : td('In-app Admin notifications active (free via Firebase)')}
            </div>
            <p className="mt-0.5 opacity-90">
              {waStatus?.configured
                ? td('New community place suggestions appear live here and trigger an optional CallMeBot WhatsApp alert.')
                : td('New community place submissions appear here in real time with pending counts. Optional WhatsApp alerts (CallMeBot) can be enabled later when registration reopens; Meta Cloud API and Twilio are disabled.')}
            </p>
          </div>
        </div>
        {waStatus?.configured && (
          <button
            type="button"
            disabled={waTesting}
            onClick={() => void handleSendTestWhatsApp()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-emerald-600/40 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 dark:bg-surface dark:text-ink"
          >
            <Send className="h-3.5 w-3.5" />
            <span>{waTesting ? td('Sending...') : td('Send Test Alert')}</span>
          </button>
        )}
      </div>

      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {[
          { label: td('Total submissions'), val: stats.total, cls: 'text-ink', key: 'all' as const },
          { label: td('Pending'), val: stats.pending, cls: 'text-amber-600 dark:text-amber-400', key: 'pending' as const },
          { label: td('Approved'), val: stats.approved, cls: 'text-emerald-600 dark:text-emerald-400', key: 'approved' as const },
          { label: td('Rejected'), val: stats.rejected, cls: 'text-rose-600 dark:text-rose-400', key: 'rejected' as const },
          { label: td('Duplicate'), val: stats.duplicate, cls: 'text-ink-muted', key: 'duplicate' as const },
        ].map((card) => (
          <button
            key={card.label}
            type="button"
            onClick={() => setStatusFilter(card.key)}
            className={`rounded-xl border p-4 text-left transition-colors ${
              statusFilter === card.key
                ? 'border-gold bg-surface-muted'
                : 'border-line bg-surface hover:border-gold/50'
            }`}
          >
            <div className="text-[11px] text-ink-muted">{card.label}</div>
            <div className={`mt-1 font-display text-2xl font-semibold tabular-nums ${card.cls}`}>
              {card.val}
            </div>
          </button>
        ))}
      </div>

      {/* Next-step bar after publishing */}
      {lastPublished && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300/70 bg-emerald-50 p-3.5 text-xs dark:border-emerald-500/30 dark:bg-emerald-950/40">
          <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              <strong>{lastPublished.name}</strong>{' '}
              {td('is ready. You can refine photos/backups or add linked key attractions now.')}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenDestinationEditor(lastPublished)}
              className="rounded-lg border border-emerald-600/40 bg-white px-3 py-1.5 font-medium text-emerald-900 hover:bg-emerald-100 dark:bg-surface dark:text-ink"
            >
              {td('Edit destination')}
            </button>
            <button
              type="button"
              onClick={() => onOpenAttractionsForDest(lastPublished.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 font-medium text-white hover:bg-emerald-800"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {td('Add key attractions')}
            </button>
            <button
              type="button"
              onClick={() => setLastPublished(null)}
              aria-label={td('Dismiss')}
              className="p-1 text-emerald-800 hover:opacity-70 dark:text-emerald-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Filters Bar */}
      <div className="grid grid-cols-1 gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-ink-subtle" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={td('Search place, reference ID, city...')}
            className="h-9 w-full rounded-lg border border-line bg-canvas pe-3 ps-9 text-xs text-ink placeholder:text-ink-subtle focus:border-accent focus:outline-none"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as DestinationCategoryId | 'all')}
          className="h-9 rounded-lg border border-line bg-canvas px-2.5 text-xs text-ink"
        >
          <option value="all">{td('All categories')}</option>
          {DESTINATION_CATEGORIES.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {translateCategoryShort(cat.id, cat.label)}
            </option>
          ))}
        </select>
        <select
          value={stateFilter}
          onChange={(e) => {
            setStateFilter(e.target.value);
            setCityFilter('all');
          }}
          className="h-9 rounded-lg border border-line bg-canvas px-2.5 text-xs text-ink"
        >
          <option value="all">{td('All states')}</option>
          {states.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
        <select
          value={cityFilter}
          onChange={(e) => setCityFilter(e.target.value)}
          className="h-9 rounded-lg border border-line bg-canvas px-2.5 text-xs text-ink"
        >
          <option value="all">{td('All cities / districts')}</option>
          {cities.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {/* Submissions List */}
      {loading && suggestions.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center text-sm text-ink-muted">
          {td('Loading community submissions...')}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-line bg-surface p-10 text-center">
          <p className="text-sm font-medium text-ink">{td('No submissions match the selected filters.')}</p>
          <p className="mt-1 text-xs text-ink-muted">
            {td('Switch status filter to view other submissions or wait for new visitor suggestions.')}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((item) => {
            const dupes = duplicatesById[item.suggestionId] ?? [];
            const isBusy = busyId === item.suggestionId;
            const mapsHref =
              item.mapLink && isSafeExternalHttpsUrl(item.mapLink)
                ? item.mapLink
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${item.latitude},${item.longitude}`)}`;

            return (
              <article
                key={item.suggestionId}
                className="rounded-xl border border-line bg-surface p-5 transition-colors hover:border-gold/40"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-display text-lg font-semibold text-ink">
                        {item.placeName}
                      </h3>
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize ${STATUS_BADGE[item.status]}`}
                      >
                        {td(item.status)}
                      </span>
                      <span className="rounded-md border border-line bg-canvas px-2 py-0.5 text-[11px] text-ink-muted">
                        {translateCategoryShort(item.category, item.category)}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5 text-gold" />
                        {[item.city, item.district !== item.city ? item.district : '', item.state, item.country]
                          .filter(Boolean)
                          .join(', ')}
                      </span>
                      <span className="font-mono text-[11px] text-ink-subtle">
                        {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                      </span>
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-accent-text hover:underline"
                      >
                        <span>{td('View pin')}</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>

                    {item.locationName && (
                      <div className="text-xs text-ink-subtle">{item.locationName}</div>
                    )}

                    {item.description && (
                      <p className="text-sm leading-relaxed text-ink">{item.description}</p>
                    )}

                    {item.whyAdd && (
                      <p className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink-muted">
                        <strong className="text-ink">{td('Why add')}:</strong> {item.whyAdd}
                      </p>
                    )}

                    {(item.suggestedAttractions ?? []).length > 0 && (
                      <div className="rounded-lg border border-gold/30 bg-canvas p-3">
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-gold">
                          <Sparkles className="h-3.5 w-3.5" />
                          <span>
                            {td('Suggested Key Attractions')} ({item.suggestedAttractions.length})
                          </span>
                        </div>
                        <ul className="mt-2 space-y-1.5">
                          {item.suggestedAttractions.map((attr) => {
                            const distKm = Number(
                              haversineDistanceKm(
                                item.latitude,
                                item.longitude,
                                attr.latitude,
                                attr.longitude,
                              ).toFixed(1),
                            );
                            return (
                              <li
                                key={attr.id}
                                className="flex flex-wrap items-start justify-between gap-2 rounded-md border border-line bg-surface px-2.5 py-2 text-xs"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="font-semibold text-ink">
                                    {attr.name}{' '}
                                    <span className="ms-1 font-normal text-[11px] text-ink-muted">
                                      · {translateCategoryShort(attr.category, attr.category)}
                                    </span>
                                  </div>
                                  {attr.shortDescription && (
                                    <p className="mt-0.5 text-[11px] text-ink-muted">
                                      {attr.shortDescription}
                                    </p>
                                  )}
                                  <div className="mt-0.5 flex flex-wrap gap-x-3 text-[10px] text-ink-subtle">
                                    <span className="font-mono">
                                      {attr.latitude.toFixed(4)}, {attr.longitude.toFixed(4)}
                                    </span>
                                    {Number.isFinite(distKm) && distKm > 0.1 && (
                                      <span>{distKm} km {td('from main place')}</span>
                                    )}
                                    {attr.bestVisitingTime && <span>{attr.bestVisitingTime}</span>}
                                  </div>
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}

                    {dupes.length > 0 && item.status === 'pending' && (
                      <div className="rounded-lg border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <AlertTriangle className="h-4 w-4 shrink-0" />
                          <span>{td('Possible duplicate detected in catalog')}</span>
                        </div>
                        <ul className="mt-1.5 space-y-1">
                          {dupes.slice(0, 3).map((d) => (
                            <li key={d.destinationId}>
                              <strong>{d.name}</strong> ({d.city}, {d.state}) · {d.distanceKm} km ·{' '}
                              <span className="font-mono text-[10px]">{d.reason}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-[11px] text-ink-subtle">
                      <span>
                        {td('Ref')}: <code className="font-mono text-ink-muted">{item.suggestionId}</code>
                      </span>
                      <span>
                        {td('Submitted')}: {formatDate(item.submittedAt)}
                      </span>
                      {item.optionalContactEmail && (
                        <span className="inline-flex items-center gap-1 text-ink-muted">
                          <Mail className="h-3 w-3" />
                          <span>{item.optionalContactEmail}</span>
                          <span className="text-[10px] text-ink-subtle">({td('admin-only')})</span>
                        </span>
                      )}
                      {item.publishedDestinationId && (
                        <span className="text-emerald-700 dark:text-emerald-400">
                          {td('Published ID')}: <code className="font-mono">{item.publishedDestinationId}</code>
                        </span>
                      )}
                    </div>

                    {item.adminNotes && (
                      <div className="text-xs text-ink-muted">
                        <strong>{td('Admin notes')}:</strong> {item.adminNotes}
                      </div>
                    )}
                  </div>

                  {/* Submitted Image Preview */}
                  <div className="w-full shrink-0 lg:w-44">
                    {item.submittedImageReference && isSafeExternalHttpsUrl(item.submittedImageReference) ? (
                      <a
                        href={item.submittedImageReference}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block overflow-hidden rounded-lg border border-line bg-canvas"
                      >
                        <img
                          src={item.submittedImageReference}
                          alt={item.placeName}
                          referrerPolicy="no-referrer"
                          className="h-28 w-full object-cover"
                        />
                      </a>
                    ) : (
                      <div className="flex h-28 w-full items-center justify-center rounded-lg border border-dashed border-line bg-canvas text-xs text-ink-subtle">
                        <ImageIcon className="me-1.5 h-4 w-4" />
                        <span>{td('No photo')}</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Action buttons */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3.5">
                  {item.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setApproveConfirm(item)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {td('Approve and Publish')}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleOpenEdit(item)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:border-gold disabled:opacity-50"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    {td('Edit')}
                  </button>

                  {item.status !== 'duplicate' && item.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        void handleQuickStatus(
                          item,
                          'duplicate',
                          dupes[0] ? `Matches existing destination: ${dupes[0].name} (${dupes[0].destinationId}).` : item.adminNotes,
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink-muted hover:text-ink disabled:opacity-50"
                    >
                      <CopyCheck className="h-3.5 w-3.5" />
                      {td('Mark as Duplicate')}
                    </button>
                  )}

                  {item.status !== 'rejected' && item.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleQuickStatus(item, 'rejected')}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300/60 bg-canvas px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {td('Reject')}
                    </button>
                  )}

                  {item.status === 'approved' && item.publishedDestinationId && (
                    <button
                      type="button"
                      onClick={() => onOpenAttractionsForDest(item.publishedDestinationId!)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-gold/50 bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-gold" />
                      {td('Manage Key Attractions')}
                    </button>
                  )}

                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      formatWhatsAppSuggestionMessage({
                        suggestionId: item.suggestionId,
                        placeName: item.placeName,
                        category: item.category,
                        city: item.city,
                        state: item.state,
                        country: item.country,
                        latitude: item.latitude,
                        longitude: item.longitude,
                        description: item.description,
                        attractionNames: (item.suggestedAttractions ?? []).map((a) => a.name),
                        mapLink: item.mapLink,
                      }),
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300/60 bg-canvas px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:border-emerald-500/30 dark:text-emerald-300 dark:hover:bg-emerald-950/30"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    {td('WhatsApp')}
                  </a>

                  <div className="ms-auto">
                    {deleteConfirmId === item.suggestionId ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDelete(item.suggestionId)}
                          className="rounded-lg bg-rose-700 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-rose-800"
                        >
                          {td('Confirm delete')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmId(null)}
                          className="rounded-lg border border-line px-2 py-1.5 text-[11px] text-ink-muted"
                        >
                          {td('Cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmId(item.suggestionId)}
                        aria-label={td('Delete submission')}
                        className="inline-flex items-center rounded-lg border border-line p-1.5 text-ink-subtle hover:border-rose-300 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Approve & Publish Confirmation Modal */}
      {approveConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-xl">
            <h3 className="font-display text-lg font-semibold text-ink">
              {td('Approve & Publish')} — {approveConfirm.placeName}
            </h3>
            <p className="mt-1 text-xs text-ink-muted">
              {[approveConfirm.city, approveConfirm.state, approveConfirm.country].filter(Boolean).join(', ')} ·{' '}
              {translateCategoryShort(approveConfirm.category, approveConfirm.category)} ·{' '}
              <span className="font-mono">{approveConfirm.latitude.toFixed(4)}, {approveConfirm.longitude.toFixed(4)}</span>
            </p>

            {(duplicatesById[approveConfirm.suggestionId] ?? []).length > 0 && (
              <div className="mt-4 rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="font-semibold">{td('Duplicate check alert')}</div>
                <p className="mt-1">
                  {td('Similar destination(s) already exist:')}{' '}
                  {(duplicatesById[approveConfirm.suggestionId] ?? [])
                    .slice(0, 2)
                    .map((d) => `${d.name} (${d.city}, ${d.distanceKm} km)`)
                    .join(' · ')}
                </p>
              </div>
            )}

            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              {td('Choose whether to publish immediately to Explore Destinations or save as a draft while you add images, backups, and key attractions.')}
            </p>

            <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setApproveConfirm(null)}
                className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
              >
                {td('Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === approveConfirm.suggestionId}
                onClick={() => void handleConfirmPublish(approveConfirm, 'draft')}
                className="rounded-lg border border-gold/60 bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
              >
                {td('Save as Draft')}
              </button>
              <button
                type="button"
                disabled={busyId === approveConfirm.suggestionId}
                onClick={() => void handleConfirmPublish(approveConfirm, 'published')}
                className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                {td('Confirm & Publish Live')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Suggestion Modal */}
      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h3 className="font-display text-lg font-semibold text-ink">
                {td('Review & Edit Submission')}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                aria-label={td('Close dialog')}
                className="rounded-lg border border-line p-1.5 text-ink-muted hover:text-ink"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-5">
              <LocationPickerMap
                label="Verify & adjust coordinates"
                value={{
                  placeName: editing.placeName,
                  city: editing.city,
                  district: editing.district,
                  state: editing.state,
                  country: editing.country,
                  latitude: editing.latitude,
                  longitude: editing.longitude,
                }}
                catalog={destinations}
                onChange={(picked: PickedLocation) =>
                  setEditing((prev) =>
                    prev
                      ? {
                          ...prev,
                          locationName: picked.formattedAddress || prev.locationName,
                          city: picked.city || prev.city,
                          district: picked.district || prev.district,
                          state: picked.state || prev.state,
                          country: picked.country || prev.country,
                          latitude: picked.latitude,
                          longitude: picked.longitude,
                        }
                      : null,
                  )
                }
                heightClass="h-48"
              />

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Place name')}</label>
                  <input
                    type="text"
                    value={editing.placeName}
                    onChange={(e) => setEditing({ ...editing, placeName: e.target.value })}
                    className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Category')}</label>
                  <select
                    value={editing.category}
                    onChange={(e) =>
                      setEditing({ ...editing, category: e.target.value as DestinationCategoryId })
                    }
                    className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
                  >
                    {DESTINATION_CATEGORIES.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {translateCategoryShort(cat.id, cat.label)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('City / District')}</label>
                  <input
                    type="text"
                    value={editing.city}
                    onChange={(e) => setEditing({ ...editing, city: e.target.value })}
                    className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('State / UT')}</label>
                  <input
                    type="text"
                    value={editing.state}
                    onChange={(e) => setEditing({ ...editing, state: e.target.value })}
                    className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Country')}</label>
                  <input
                    type="text"
                    value={editing.country}
                    onChange={(e) => setEditing({ ...editing, country: e.target.value })}
                    className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Photograph URL (https://)')}</label>
                  <input
                    type="url"
                    value={editing.submittedImageReference}
                    onChange={(e) => setEditing({ ...editing, submittedImageReference: e.target.value })}
                    className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-sm text-ink"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Description')}</label>
                <textarea
                  rows={3}
                  value={editing.description}
                  onChange={(e) => setEditing({ ...editing, description: e.target.value })}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-muted">{td('Admin review notes')}</label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder={td('Verification notes, licensing check, or reason for rejection/duplicate...')}
                  className="w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink"
                />
              </div>

              {(editing.suggestedAttractions ?? []).length > 0 && (
                <div className="space-y-2 border-t border-line pt-3">
                  <div className="text-xs font-semibold text-ink">
                    {td('Suggested Key Attractions')} ({editing.suggestedAttractions.length})
                  </div>
                  {editing.suggestedAttractions.map((attr) => (
                    <div
                      key={attr.id}
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-canvas p-2.5 text-xs"
                    >
                      <input
                        type="text"
                        value={attr.name}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            suggestedAttractions: editing.suggestedAttractions.map((a) =>
                              a.id === attr.id ? { ...a, name: e.target.value } : a,
                            ),
                          })
                        }
                        className="h-8 flex-1 min-w-[160px] rounded border border-line bg-surface px-2.5 text-xs text-ink"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({
                            ...editing,
                            suggestedAttractions: editing.suggestedAttractions.filter(
                              (a) => a.id !== attr.id,
                            ),
                          })
                        }
                        aria-label={td('Remove attraction')}
                        className="rounded border border-line bg-surface p-1.5 text-ink-subtle hover:border-rose-300 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3.5">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-medium text-ink"
              >
                {td('Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === editing.suggestionId}
                onClick={() => void handleSaveEdit(false)}
                className="rounded-lg border border-gold/60 bg-canvas px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted"
              >
                {td('Save Changes')}
              </button>
              <button
                type="button"
                disabled={busyId === editing.suggestionId}
                onClick={() => void handleSaveEdit(true)}
                className="rounded-lg bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover"
              >
                {td('Approve and Publish')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
