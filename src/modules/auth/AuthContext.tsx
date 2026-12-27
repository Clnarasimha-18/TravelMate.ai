import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile as updateFirebaseProfile,
  type User,
} from 'firebase/auth';
import { mapFirebaseAuthError, type AuthModalMode } from './authGate';
import type {
  Destination,
  DestinationCategoryId,
  DestinationSuggestion,
  SavedJourney,
  SavedTrip,
  UserPreferences,
  UserProfile,
} from '../../types/domain';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  googleProvider,
} from '../../lib/firebase';
import {
  OperationType,
  reportSupabaseError,
  supabase,
  testSupabaseConnection,
} from '../../lib/supabase';
import {
  clampStr,
  destinationOverrideSchema,
  LIMITS,
  sanitizeFirestoreId,
  suggestionWriteSchema,
  userPreferencesWriteSchema,
  userPrivateInfoSchema,
  userProfileWriteSchema,
} from '../../lib/firestoreValidation';
import {
  loadDestinations,
  persistDestinations,
  resetDestinationsToSeed,
  slugifyDestinationName,
} from '../destinations/repository';

const FAVS_KEY = 'travelmate_ai_favourites_v1';
const TRIPS_KEY = 'travelmate_ai_trips_v1';
const JOURNEYS_KEY = 'travelmate_ai_journeys_v1';
const SUGGESTIONS_KEY = 'travelmate_ai_suggestions_v1';
const PROFILE_KEY = 'travelmate_ai_profile_v1';
const PREFS_KEY = 'travelmate_ai_preferences_v1';

const DEFAULT_PROFILE: UserProfile = {
  name: 'Guest Traveller',
  email: '',
  homeCity: 'Hyderabad',
  preferredStyle: 'Balanced',
  isDemoMode: true,
  role: 'user',
  emailVerified: false,
};

const DEFAULT_PREFERENCES: UserPreferences = {
  preferredCategories: [],
  interests: [],
  budgetLevel: 'Moderate',
  preferredDurationDays: 3,
  preferredRegion: '',
  travelStyle: 'Balanced',
  personalizationEnabled: true,
};

const STARTER_JOURNEYS: SavedJourney[] = [
  {
    id: 'starter-hyd-tpt',
    title: 'Hyderabad to Tirupati Heritage & Temple Drive',
    startLocation: {
      id: 'start-hyderabad',
      destinationId: 'charminar',
      name: 'Charminar (Hyderabad)',
      city: 'Hyderabad',
      state: 'Telangana',
      lat: 17.3616,
      lng: 78.4747,
      isMandatory: true,
      isCustom: false,
    },
    endLocation: {
      id: 'end-tirupati',
      destinationId: 'tirumala-temple',
      name: 'Tirumala Temple',
      city: 'Tirupati',
      state: 'Andhra Pradesh',
      lat: 13.6833,
      lng: 79.3474,
      isMandatory: true,
      isCustom: false,
    },
    intermediateStops: [
      {
        id: 'stop-kurnool-fort-konda-reddy-buruju',
        destinationId: 'kurnool-fort-konda-reddy-buruju',
        name: 'Kurnool Fort (Konda Reddy Buruju)',
        city: 'Kurnool',
        state: 'Andhra Pradesh',
        lat: 15.8331,
        lng: 78.0537,
        isMandatory: false,
        isCustom: false,
      },
      {
        id: 'stop-gandikota',
        destinationId: 'gandikota',
        name: 'Gandikota',
        city: 'Kadapa',
        state: 'Andhra Pradesh',
        lat: 14.8152,
        lng: 78.2886,
        isMandatory: false,
        isCustom: false,
      },
      {
        id: 'stop-ahobilam-temple',
        destinationId: 'ahobilam-temple',
        name: 'Ahobilam Temple',
        city: 'Ahobilam',
        state: 'Andhra Pradesh',
        lat: 15.1375,
        lng: 78.6788,
        isMandatory: false,
        isCustom: false,
      },
    ],
    startDate: '2027-01-16',
    daysCount: 4,
    travellers: 4,
    travelMode: 'CAR',
    totalBudgetInr: 28000,
    interests: ['Temples', 'Heritage', 'Valleys'],
    status: 'Planned',
    notes: 'Starter multi-stop corridor journey. Open in Plan Your Journey to inspect live Google Maps routing and edit stops.',
    createdAt: '2026-12-20T09:00:00.000Z',
    updatedAt: '2026-12-20T09:00:00.000Z',
  },
];

export type SyncStatus = 'local' | 'syncing' | 'cloud';

interface AppStateValue {
  // Real Firebase Authentication & RBAC
  user: User | null;
  authReady: boolean;
  authLoading: boolean;
  authError: string | null;
  isAdmin: boolean;
  adminVerifying: boolean;
  verifyAdminSession: () => Promise<boolean>;
  syncStatus: SyncStatus;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  reloadUserSession: () => Promise<{ emailVerified: boolean }>;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
  authModalOpen: boolean;
  authModalMode: AuthModalMode;
  authModalReason: string | null;
  authModalRedirectTo: string | null;
  openAuthModal: (mode: AuthModalMode, options?: { reason?: string; redirectTo?: string }) => void;
  closeAuthModal: () => void;

  destinations: Destination[];
  addDestination: (dest: Destination) => void;
  updateDestination: (dest: Destination) => void;
  deleteDestination: (id: string) => void;
  toggleFeatured: (id: string) => void;
  resetCatalog: () => void;

  favouriteIds: string[];
  toggleFavourite: (id: string) => void;
  isFavourite: (id: string) => boolean;

  trips: SavedTrip[];
  addTrip: (trip: SavedTrip) => void;
  addDestinationToTrip: (destinationId: string) => void;
  updateTripStatus: (tripId: string, status: SavedTrip['status']) => void;
  deleteTrip: (tripId: string) => void;

  journeys: SavedJourney[];
  saveJourney: (journey: SavedJourney) => void;
  duplicateJourney: (journeyId: string) => SavedJourney | null;
  updateJourneyStatus: (journeyId: string, status: SavedJourney['status']) => void;
  deleteJourney: (journeyId: string) => void;

  suggestions: DestinationSuggestion[];
  submitSuggestion: (suggestion: Omit<DestinationSuggestion, 'id' | 'status' | 'createdAt'>) => void;
  approveSuggestion: (suggestionId: string) => void;
  rejectSuggestion: (suggestionId: string) => void;

  profile: UserProfile;
  updateProfile: (next: Partial<UserProfile>) => void;

  preferences: UserPreferences;
  updatePreferences: (next: Partial<UserPreferences>) => void;
}

const AppStateContext = createContext<AppStateValue | null>(null);

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function serializeJourneyRow(uid: string, j: SavedJourney) {
  return {
    id: sanitizeFirestoreId(j.id),
    owner_id: uid,
    title: clampStr(j.title, LIMITS.titleMax) || 'Untitled Journey',
    start_date: clampStr(j.startDate, 32),
    days_count: Math.max(1, Math.min(60, Math.round(j.daysCount || 1))),
    travellers: Math.max(1, Math.min(50, Math.round(j.travellers || 1))),
    travel_mode: j.travelMode,
    total_budget_inr: Math.max(0, Math.min(10000000, Number(j.totalBudgetInr || 0))),
    status: j.status,
    notes: clampStr(j.notes, LIMITS.notesMax),
    start_location: j.startLocation ?? {},
    end_location: j.endLocation ?? {},
    intermediate_stops: (j.intermediateStops ?? []).slice(0, LIMITS.maxIntermediateStops),
    interests: (j.interests ?? []).slice(0, 10).map((s) => clampStr(s, 60)),
    total_distance_km: typeof j.totalDistanceKm === 'number' ? Math.max(0, j.totalDistanceKm) : null,
    total_duration_minutes: typeof j.totalDurationMinutes === 'number' ? Math.max(0, j.totalDurationMinutes) : null,
    route_source: j.routeSource ?? null,
  };
}

export function AppStateProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('login');
  const [authModalReason, setAuthModalReason] = useState<string | null>(null);
  const [authModalRedirectTo, setAuthModalRedirectTo] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminVerifying, setAdminVerifying] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');

  const verifyAdminSession = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current || !current.emailVerified) {
      setIsAdmin(false);
      return false;
    }
    setAdminVerifying(true);
    try {
      const idToken = await current.getIdToken(false);
      const resp = await fetch('/api/admin/verify', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        cache: 'no-store',
      });
      if (!resp.ok) {
        setIsAdmin(false);
        return false;
      }
      const data = (await resp.json()) as { authorized?: boolean };
      const allowed = data.authorized === true;
      setIsAdmin(allowed);
      return allowed;
    } catch {
      // Fail closed: never grant admin if server verification is unreachable.
      setIsAdmin(false);
      return false;
    } finally {
      setAdminVerifying(false);
    }
  }, []);

  const [destinations, setDestinations] = useState<Destination[]>(() => loadDestinations());
  const [favouriteIds, setFavouriteIds] = useState<string[]>(() =>
    readJson<string[]>(FAVS_KEY, ['tirumala-temple', 'taj-mahal']),
  );
  const [trips, setTrips] = useState<SavedTrip[]>(() =>
    readJson<SavedTrip[]>(TRIPS_KEY, [
      {
        id: 'sample-south-trip',
        title: 'Deccan & Tirupati Heritage Loop',
        destinationIds: ['tirumala-temple', 'charminar', 'golconda-fort'],
        travellers: 2,
        budgetLevel: 'Moderate',
        status: 'Planning',
        notes: 'Starter saved trip (local). Sign in to sync journeys & favourites to Supabase.',
        createdAt: '2026-12-01T09:00:00.000Z',
      },
    ]),
  );
  const [journeys, setJourneys] = useState<SavedJourney[]>(() =>
    readJson<SavedJourney[]>(JOURNEYS_KEY, STARTER_JOURNEYS),
  );
  const [suggestions, setSuggestions] = useState<DestinationSuggestion[]>(() =>
    readJson<DestinationSuggestion[]>(SUGGESTIONS_KEY, []),
  );
  const [profile, setProfile] = useState<UserProfile>(() =>
    readJson<UserProfile>(PROFILE_KEY, DEFAULT_PROFILE),
  );
  const [preferences, setPreferences] = useState<UserPreferences>(() =>
    readJson<UserPreferences>(PREFS_KEY, DEFAULT_PREFERENCES),
  );

  // Startup connection validation & complete any pending Google redirect sign-in
  useEffect(() => {
    void testSupabaseConnection();
    const REDIRECT_FLAG = 'tm_google_redirect_pending';
    const wasRedirectPending = (() => {
      try {
        return sessionStorage.getItem(REDIRECT_FLAG) === '1';
      } catch {
        return false;
      }
    })();

    void getRedirectResult(auth)
      .then((result) => {
        try {
          sessionStorage.removeItem(REDIRECT_FLAG);
        } catch {
          /* ignore */
        }
        if (result?.user) {
          setAuthError(null);
          setAuthModalOpen(false);
        } else if (wasRedirectPending && !auth.currentUser) {
          setAuthError(
            'Google Sign-In redirect was blocked by your browser privacy settings. Please allow popups for travelmateai-seven.vercel.app and click Continue with Google again.',
          );
          if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/admin/login')) {
            setAuthModalOpen(true);
          }
        }
      })
      .catch((err) => {
        try {
          sessionStorage.removeItem(REDIRECT_FLAG);
        } catch {
          /* ignore */
        }
        const code = (err as { code?: string })?.code ?? '';
        if (code) {
          setAuthError(mapFirebaseAuthError(code, err instanceof Error ? err.message : undefined));
          if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/admin/login')) {
            setAuthModalOpen(true);
          }
        }
      });
  }, []);

  // Load bounded destination overrides/records from Supabase Postgres
  useEffect(() => {
    const client = supabase;
    if (!client) return;
    let active = true;
    async function loadOverrides() {
      try {
        const req = isAdmin
          ? client!.from('destinations').select('*').limit(100)
          : client!.from('destinations').select('*').eq('status', 'published').limit(100);
        const { data: rows, error } = await req;
        if (!active || error || !rows || rows.length === 0) return;

        const patchById = new Map<string, Partial<Destination>>();
        for (const data of rows as Record<string, unknown>[]) {
          const id = typeof data.id === 'string' ? data.id : '';
          if (!id) continue;
          patchById.set(id, {
            id,
            slug: id,
            name: typeof data.name === 'string' ? data.name : undefined,
            country: typeof data.country === 'string' ? data.country : undefined,
            state: typeof data.state === 'string' ? data.state : undefined,
            district: typeof data.district === 'string' ? data.district : undefined,
            city: typeof data.city === 'string' ? data.city : undefined,
            region: typeof data.region === 'string' ? (data.region as Destination['region']) : undefined,
            category: typeof data.category === 'string' ? (data.category as DestinationCategoryId) : undefined,
            type: typeof data.type === 'string' ? (data.type as Destination['type']) : undefined,
            shortDescription: typeof data.short_description === 'string' ? data.short_description : undefined,
            description:
              typeof data.description === 'string' && data.description.length > 0 ? data.description : undefined,
            latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
            longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
            placeId: typeof data.place_id === 'string' && data.place_id ? data.place_id : undefined,
            imageUrl:
              typeof data.image_url === 'string' && data.image_url.length > 0 ? data.image_url : undefined,
            galleryUrls: Array.isArray(data.gallery_urls)
              ? data.gallery_urls.filter((u): u is string => typeof u === 'string' && u.length > 0)
              : undefined,
            travelTips: Array.isArray(data.travel_tips)
              ? data.travel_tips.filter((u): u is string => typeof u === 'string' && u.length > 0)
              : undefined,
            isFeatured: typeof data.is_featured === 'boolean' ? data.is_featured : undefined,
            status: data.status === 'draft' ? 'draft' : 'published',
            translations:
              data.translations && typeof data.translations === 'object'
                ? (data.translations as Destination['translations'])
                : undefined,
            createdAt: typeof data.created_at === 'string' ? data.created_at : undefined,
            updatedAt: typeof data.updated_at === 'string' ? data.updated_at : undefined,
            visitingInfo:
              data.best_season ||
              data.ideal_duration ||
              data.opening_note ||
              data.entry_fee_note ||
              data.official_source_label
                ? {
                    bestSeason:
                      typeof data.best_season === 'string' && data.best_season
                        ? data.best_season
                        : 'October–March',
                    idealDuration:
                      typeof data.ideal_duration === 'string' && data.ideal_duration
                        ? data.ideal_duration
                        : '1–2 days',
                    openingNote:
                      typeof data.opening_note === 'string' && data.opening_note
                        ? data.opening_note
                        : 'Confirm current hours locally.',
                    entryFeeNote:
                      typeof data.entry_fee_note === 'string' && data.entry_fee_note
                        ? data.entry_fee_note
                        : 'Confirm current fee policy locally.',
                    officialSourceLabel:
                      typeof data.official_source_label === 'string' && data.official_source_label
                        ? data.official_source_label
                        : 'TravelMate AI Admin',
                  }
                : undefined,
          });
        }

        setDestinations((prev) => {
          const existingIds = new Set<string>();
          const merged = prev.map((d) => {
            existingIds.add(d.id);
            const patch = patchById.get(d.id);
            if (!patch) return d;
            const cleanPatch = Object.fromEntries(
              Object.entries(patch).filter(([, v]) => v !== undefined),
            ) as Partial<Destination>;
            return {
              ...d,
              ...cleanPatch,
              visitingInfo: cleanPatch.visitingInfo
                ? { ...d.visitingInfo, ...cleanPatch.visitingInfo }
                : d.visitingInfo,
            };
          });

          const brandNew: Destination[] = [];
          patchById.forEach((patch, id) => {
            if (!existingIds.has(id) && patch.name && patch.city && patch.state) {
              brandNew.push({
                id,
                slug: id,
                name: patch.name,
                country: patch.country || 'India',
                state: patch.state,
                district: patch.district,
                city: patch.city,
                region: patch.region || 'South India',
                category: patch.category || 'attractions',
                type: patch.type || 'Heritage',
                shortDescription: patch.shortDescription || patch.name,
                description: patch.description || patch.shortDescription || patch.name,
                latitude: patch.latitude ?? 20.5937,
                longitude: patch.longitude ?? 78.9629,
                placeId: patch.placeId,
                popularityScore: 75,
                isFeatured: Boolean(patch.isFeatured),
                isTrending: false,
                isHiddenGem: false,
                status: patch.status ?? 'published',
                imageUrl: patch.imageUrl,
                galleryUrls: patch.galleryUrls ?? (patch.imageUrl ? [patch.imageUrl] : []),
                attractions: [],
                nearbyIds: [],
                travelTips: patch.travelTips ?? ['Confirm current timings and entry rules locally.'],
                tags: [patch.category || 'attractions', patch.state.toLowerCase()],
                visitingInfo: patch.visitingInfo ?? {
                  bestSeason: 'October–March',
                  idealDuration: '1–2 days',
                  openingNote: 'Confirm current hours locally.',
                  entryFeeNote: 'Confirm current fee policy locally.',
                  officialSourceLabel: 'TravelMate AI Admin',
                },
                verificationStatus: 'verified-overview',
                translations: patch.translations,
                createdAt: patch.createdAt,
                updatedAt: patch.updatedAt,
              });
            }
          });

          return brandNew.length > 0 ? [...brandNew, ...merged] : merged;
        });
      } catch {
        // Public seed catalog remains usable if offline or empty
      }
    }
    void loadOverrides();
    return () => {
      active = false;
    };
  }, [isAdmin]);

  // Subscribe to Firebase Auth & hydrate Supabase Postgres state securely
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);

      if (!fbUser) {
        setIsAdmin(false);
        setAdminVerifying(false);
        setSyncStatus('local');
        setProfile(readJson<UserProfile>(PROFILE_KEY, DEFAULT_PROFILE));
        setAuthReady(true);
        return;
      }

      if (!supabase) {
        setIsAdmin(false);
        setAdminVerifying(false);
        setSyncStatus('local');
        setAuthReady(true);
        return;
      }

      setSyncStatus('syncing');
      const uid = fbUser.uid;
      const verified = fbUser.emailVerified;

      // Strictly verify admin authorization on the backend (fail-closed; never trust client role/localStorage).
      let adminFlag = false;
      if (verified) {
        setAdminVerifying(true);
        try {
          const idToken = await fbUser.getIdToken(false);
          const resp = await fetch('/api/admin/verify', {
            method: 'GET',
            headers: { Authorization: `Bearer ${idToken}` },
            cache: 'no-store',
          });
          if (resp.ok) {
            const data = (await resp.json()) as { authorized?: boolean };
            adminFlag = data.authorized === true;
          }
        } catch {
          adminFlag = false;
        } finally {
          setAdminVerifying(false);
        }
      } else {
        setAdminVerifying(false);
      }
      setIsAdmin(adminFlag);

      try {
        // 1. User profile (non-PII)
        const { data: userRow } = await supabase
          .from('user_profiles')
          .select('*')
          .eq('owner_id', uid)
          .maybeSingle();
        const fallbackDisplay = clampStr(fbUser.displayName || 'TravelMate User', LIMITS.displayNameMax);

        const storedAvatar = (() => {
          try {
            return localStorage.getItem(`tm_avatar_${uid}`) || '';
          } catch {
            return '';
          }
        })();
        const storedPhone = (() => {
          try {
            return localStorage.getItem(`tm_phone_${uid}`) || '';
          } catch {
            return '';
          }
        })();
        const storedEmailOverride = (() => {
          try {
            return localStorage.getItem(`tm_email_${uid}`);
          } catch {
            return null;
          }
        })();
        const resolvedPhoto = storedAvatar || fbUser.photoURL || undefined;
        const resolvedPhone = storedPhone || fbUser.phoneNumber || '';
        const resolvedEmail = storedEmailOverride !== null ? storedEmailOverride : (fbUser.email ?? '');

        if (userRow) {
          setProfile({
            uid,
            name: typeof userRow.display_name === 'string' ? userRow.display_name : fallbackDisplay,
            email: resolvedEmail,
            photoUrl: resolvedPhoto,
            phone: resolvedPhone,
            homeCity: typeof userRow.home_city === 'string' ? userRow.home_city : 'Hyderabad',
            preferredStyle:
              userRow.preferred_style === 'Cultural' ||
              userRow.preferred_style === 'Nature' ||
              userRow.preferred_style === 'Relaxed'
                ? userRow.preferred_style
                : 'Balanced',
            role: adminFlag ? 'admin' : 'user',
            emailVerified: verified,
            isDemoMode: false,
          });
        } else if (verified) {
          const validProfile = userProfileWriteSchema.parse({
            ownerId: uid,
            displayName: fallbackDisplay,
            homeCity: 'Hyderabad',
            preferredStyle: 'Balanced',
            role: 'user',
          });
          await supabase.from('user_profiles').upsert({
            owner_id: uid,
            display_name: validProfile.displayName,
            home_city: validProfile.homeCity,
            preferred_style: validProfile.preferredStyle,
            role: 'user',
          });
          setProfile({
            uid,
            name: validProfile.displayName,
            email: resolvedEmail,
            photoUrl: resolvedPhoto,
            phone: resolvedPhone,
            homeCity: validProfile.homeCity,
            preferredStyle: validProfile.preferredStyle,
            role: adminFlag ? 'admin' : 'user',
            emailVerified: verified,
            isDemoMode: false,
          });
        } else {
          setProfile({
            uid,
            name: fallbackDisplay,
            email: resolvedEmail,
            photoUrl: resolvedPhoto,
            phone: resolvedPhone,
            homeCity: 'Hyderabad',
            preferredStyle: 'Balanced',
            role: adminFlag ? 'admin' : 'user',
            emailVerified: false,
            isDemoMode: false,
          });
        }

        // 2. Isolated PII (user_private_info)
        if (verified && fbUser.email) {
          const photo = fbUser.photoURL && fbUser.photoURL.startsWith('https://') ? fbUser.photoURL : '';
          const validPrivate = userPrivateInfoSchema.safeParse({
            ownerId: uid,
            email: fbUser.email,
            photoUrl: photo,
          });
          if (validPrivate.success) {
            await supabase.from('user_private_info').upsert({
              owner_id: uid,
              email: validPrivate.data.email,
              photo_url: validPrivate.data.photoUrl ?? '',
            });
          }
        }

        // 3. Preferences
        const { data: prefsRow } = await supabase
          .from('user_preferences')
          .select('*')
          .eq('owner_id', uid)
          .maybeSingle();
        if (prefsRow) {
          setPreferences({
            preferredCategories: Array.isArray(prefsRow.preferred_categories)
              ? (prefsRow.preferred_categories as DestinationCategoryId[])
              : [],
            interests: Array.isArray(prefsRow.interests) ? (prefsRow.interests as string[]) : [],
            budgetLevel: prefsRow.budget_level ?? 'Moderate',
            preferredDurationDays:
              typeof prefsRow.preferred_duration_days === 'number' ? prefsRow.preferred_duration_days : 3,
            preferredRegion: typeof prefsRow.preferred_region === 'string' ? prefsRow.preferred_region : '',
            travelStyle: prefsRow.travel_style ?? 'Balanced',
            personalizationEnabled:
              typeof prefsRow.personalization_enabled === 'boolean' ? prefsRow.personalization_enabled : true,
          });
        }

        // 4. Favourites
        const { data: favRows } = await supabase
          .from('favourites')
          .select('destination_id')
          .eq('owner_id', uid)
          .limit(100);
        if (Array.isArray(favRows)) {
          setFavouriteIds(favRows.map((r) => String(r.destination_id)).filter(Boolean));
        }

        // 5. Saved Journeys
        const { data: journeyRows } = await supabase
          .from('journeys')
          .select('*')
          .eq('owner_id', uid)
          .order('updated_at', { ascending: false })
          .limit(50);
        if (Array.isArray(journeyRows)) {
          setJourneys(
            journeyRows.map((d) => ({
              id: String(d.id),
              title: String(d.title ?? 'Untitled Journey'),
              startLocation: d.start_location,
              endLocation: d.end_location,
              intermediateStops: Array.isArray(d.intermediate_stops) ? d.intermediate_stops : [],
              startDate: String(d.start_date ?? ''),
              daysCount: Number(d.days_count ?? 1),
              travellers: Number(d.travellers ?? 1),
              travelMode: d.travel_mode ?? 'CAR',
              totalBudgetInr: Number(d.total_budget_inr ?? 0),
              interests: Array.isArray(d.interests) ? d.interests : [],
              status: d.status ?? 'Draft',
              notes: String(d.notes ?? ''),
              totalDistanceKm: typeof d.total_distance_km === 'number' ? d.total_distance_km : undefined,
              totalDurationMinutes:
                typeof d.total_duration_minutes === 'number' ? d.total_duration_minutes : undefined,
              routeSource: d.route_source ?? undefined,
              createdAt: String(d.created_at ?? new Date().toISOString()),
              updatedAt: String(d.updated_at ?? new Date().toISOString()),
            })),
          );
        }

        // 6. Suggestions
        const sugReq = adminFlag
          ? supabase.from('suggestions').select('*').order('created_at', { ascending: false }).limit(100)
          : supabase
              .from('suggestions')
              .select('*')
              .eq('author_id', uid)
              .order('created_at', { ascending: false })
              .limit(50);
        const { data: sugRows } = await sugReq;
        if (Array.isArray(sugRows)) {
          setSuggestions(
            sugRows.map((d) => ({
              id: String(d.id),
              name: String(d.name ?? ''),
              state: String(d.state ?? ''),
              district: String(d.district ?? ''),
              city: String(d.city ?? ''),
              category: (d.category as DestinationCategoryId) ?? 'attractions',
              description: String(d.description ?? ''),
              submittedBy: String(d.author_id ?? uid),
              sourceNote: String(d.source_note ?? ''),
              status: d.status ?? 'pending',
              createdAt: String(d.created_at ?? new Date().toISOString()),
            })),
          );
        }

        setSyncStatus('cloud');
      } catch (err) {
        console.error('Failed to hydrate Supabase user session:', err);
        setAuthError('Signed in, but could not sync all cloud records. Check connection and try again.');
        setSyncStatus('local');
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  // Local persistence mirrors (for offline/guest mode)
  useEffect(() => {
    persistDestinations(destinations);
  }, [destinations]);

  useEffect(() => {
    if (!user) {
      try { localStorage.setItem(FAVS_KEY, JSON.stringify(favouriteIds)); } catch { /* ignore */ }
    }
  }, [favouriteIds, user]);

  useEffect(() => {
    try { localStorage.setItem(TRIPS_KEY, JSON.stringify(trips)); } catch { /* ignore */ }
  }, [trips]);

  useEffect(() => {
    if (!user) {
      try { localStorage.setItem(JOURNEYS_KEY, JSON.stringify(journeys)); } catch { /* ignore */ }
    }
  }, [journeys, user]);

  useEffect(() => {
    if (!user) {
      try { localStorage.setItem(SUGGESTIONS_KEY, JSON.stringify(suggestions)); } catch { /* ignore */ }
    }
  }, [suggestions, user]);

  useEffect(() => {
    if (!user) {
      try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch { /* ignore */ }
    }
  }, [profile, user]);

  useEffect(() => {
    if (!user) {
      try { localStorage.setItem(PREFS_KEY, JSON.stringify(preferences)); } catch { /* ignore */ }
    }
  }, [preferences, user]);

  const signInWithGoogle = useCallback(async (): Promise<boolean> => {
    setAuthLoading(true);
    setAuthError(null);

    const isMobileBrowser =
      typeof window !== 'undefined' &&
      (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
        window.matchMedia('(max-width: 767px)').matches);

    const startRedirect = async (): Promise<boolean> => {
      try {
        try {
          sessionStorage.setItem('tm_google_redirect_pending', '1');
        } catch {
          /* ignore */
        }
        await signInWithRedirect(auth, googleProvider);
        return false;
      } catch (redirErr) {
        try {
          sessionStorage.removeItem('tm_google_redirect_pending');
        } catch {
          /* ignore */
        }
        const redirCode = (redirErr as { code?: string })?.code ?? '';
        setAuthError(
          mapFirebaseAuthError(
            redirCode,
            redirErr instanceof Error ? redirErr.message : undefined,
          ),
        );
        return false;
      }
    };

    // On mobile browsers (Android Chrome / iOS Safari / in-app tabs), popups frequently close
    // before finishing login. Use same-origin redirect directly (authDomain = travelmateai-seven.vercel.app).
    if (isMobileBrowser) {
      try {
        return await startRedirect();
      } finally {
        setAuthLoading(false);
      }
    }

    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/popup-closed-by-user' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        return await startRedirect();
      }
      if (code === 'auth/cancelled-popup-request') {
        return false;
      }
      setAuthError(mapFirebaseAuthError(code, err instanceof Error ? err.message : undefined));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string): Promise<boolean> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setAuthError(mapFirebaseAuthError(code, err instanceof Error ? err.message : undefined));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (name: string, email: string, password: string): Promise<boolean> => {
      setAuthLoading(true);
      setAuthError(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const cleanName = clampStr(name, LIMITS.displayNameMax);
        if (cleanName) {
          await updateFirebaseProfile(cred.user, { displayName: cleanName });
        }
        try {
          await sendEmailVerification(cred.user);
        } catch {
          // Do not block account creation if verification email delivery is throttled
        }
        return true;
      } catch (err) {
        const code = (err as { code?: string })?.code ?? '';
        setAuthError(mapFirebaseAuthError(code, err instanceof Error ? err.message : undefined));
        return false;
      } finally {
        setAuthLoading(false);
      }
    },
    [],
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      setAuthError(mapFirebaseAuthError(code, err instanceof Error ? err.message : undefined));
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    try {
      await sendEmailVerification(auth.currentUser);
      return true;
    } catch {
      return false;
    }
  }, []);

  const reloadUserSession = useCallback(async (): Promise<{
    emailVerified: boolean;
  }> => {
    const current = auth.currentUser;
    if (!current) return { emailVerified: false };
    try {
      await current.reload();
      await current.getIdToken(true);
      const emailVerified = Boolean(current.emailVerified);
      setUser({ ...current } as User);
      setProfile((prev) => ({
        ...prev,
        emailVerified,
      }));
      if (emailVerified) {
        await verifyAdminSession();
      }
      return { emailVerified };
    } catch {
      return { emailVerified: Boolean(current.emailVerified) };
    }
  }, [verifyAdminSession]);

  const openAuthModal = useCallback(
    (mode: AuthModalMode, options?: { reason?: string; redirectTo?: string }) => {
      setAuthError(null);
      setAuthModalMode(mode);
      setAuthModalReason(options?.reason ?? null);
      setAuthModalRedirectTo(options?.redirectTo ?? null);
      setAuthModalOpen(true);
    },
    [],
  );

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthError(null);
    setAuthModalReason(null);
    setAuthModalRedirectTo(null);
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setFavouriteIds(readJson<string[]>(FAVS_KEY, ['tirumala-temple', 'taj-mahal']));
      setJourneys(readJson<SavedJourney[]>(JOURNEYS_KEY, STARTER_JOURNEYS));
      setSuggestions(readJson<DestinationSuggestion[]>(SUGGESTIONS_KEY, []));
      setPreferences(readJson<UserPreferences>(PREFS_KEY, DEFAULT_PREFERENCES));
      setIsAdmin(false);
      setSyncStatus('local');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign out right now.');
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const persistAdminOverride = useCallback(
    async (dest: Destination) => {
      if (!supabase || !user || !isAdmin || !user.emailVerified) return;
      const safeId = sanitizeFirestoreId(dest.id);
      const valid = destinationOverrideSchema.safeParse({
        id: safeId,
        name: clampStr(dest.name, 120),
        country: clampStr(dest.country || 'India', 80),
        state: clampStr(dest.state, 80),
        district: clampStr(dest.district ?? '', 80),
        city: clampStr(dest.city, 80),
        region: clampStr(dest.region, 60),
        category: clampStr(dest.category, 50),
        type: clampStr(dest.type, 40),
        shortDescription: clampStr(dest.shortDescription || dest.name, LIMITS.shortDescMax),
        description: clampStr(dest.description || dest.shortDescription || dest.name, 3000),
        latitude: Number.isFinite(dest.latitude) ? dest.latitude : undefined,
        longitude: Number.isFinite(dest.longitude) ? dest.longitude : undefined,
        placeId: dest.placeId ? clampStr(dest.placeId, 200) : undefined,
        bestSeason: clampStr(dest.visitingInfo?.bestSeason ?? '', 120),
        idealDuration: clampStr(dest.visitingInfo?.idealDuration ?? '', 80),
        openingNote: clampStr(dest.visitingInfo?.openingNote ?? '', 400),
        entryFeeNote: clampStr(dest.visitingInfo?.entryFeeNote ?? '', 400),
        officialSourceLabel: clampStr(dest.visitingInfo?.officialSourceLabel ?? '', 160),
        imageUrl: dest.imageUrl && (dest.imageUrl.startsWith('https://') || dest.imageUrl.startsWith('/'))
          ? clampStr(dest.imageUrl, LIMITS.urlMax)
          : '',
        galleryUrls: (dest.galleryUrls ?? [])
          .filter((u) => u.startsWith('https://') || u.startsWith('/'))
          .slice(0, 12)
          .map((u) => clampStr(u, LIMITS.urlMax)),
        travelTips: (dest.travelTips ?? []).slice(0, 12).map((tip) => clampStr(tip, 300)),
        isFeatured: Boolean(dest.isFeatured),
        status: dest.status === 'draft' ? 'draft' : 'published',
        ...(dest.translations && Object.keys(dest.translations).length > 0
          ? { translations: dest.translations }
          : {}),
        updatedBy: user.uid,
      });
      if (!valid.success) {
        setAuthError(valid.error.issues[0]?.message ?? 'Destination validation failed.');
        return;
      }
      const d = valid.data;
      const { error } = await supabase.from('destinations').upsert({
        id: safeId,
        name: d.name,
        country: d.country,
        state: d.state,
        district: d.district ?? '',
        city: d.city,
        region: d.region ?? '',
        category: d.category,
        type: d.type ?? '',
        short_description: d.shortDescription,
        description: d.description ?? '',
        latitude: d.latitude ?? 0,
        longitude: d.longitude ?? 0,
        place_id: d.placeId ?? '',
        best_season: d.bestSeason ?? '',
        ideal_duration: d.idealDuration ?? '',
        opening_note: d.openingNote ?? '',
        entry_fee_note: d.entryFeeNote ?? '',
        official_source_label: d.officialSourceLabel ?? '',
        image_url: d.imageUrl ?? '',
        gallery_urls: d.galleryUrls ?? [],
        travel_tips: d.travelTips ?? [],
        is_featured: d.isFeatured,
        status: d.status ?? 'published',
        translations: d.translations ?? {},
        created_by: user.uid,
        updated_by: user.uid,
      });
      if (error) {
        setAuthError(reportSupabaseError(error, OperationType.WRITE, `destinations/${safeId}`));
      }
    },
    [user, isAdmin],
  );

  const addDestination = (dest: Destination) => {
    if (!isAdmin) return;
    setDestinations((prev) => [dest, ...prev]);
    void persistAdminOverride(dest);
  };

  const updateDestination = (dest: Destination) => {
    if (!isAdmin) return;
    setDestinations((prev) => prev.map((d) => (d.id === dest.id ? dest : d)));
    void persistAdminOverride(dest);
  };

  const deleteDestination = (id: string) => {
    if (!isAdmin) return;
    setDestinations((prev) => prev.filter((d) => d.id !== id));
    setFavouriteIds((prev) => prev.filter((fid) => fid !== id));
    if (supabase && user?.emailVerified) {
      const safeId = sanitizeFirestoreId(id);
      void supabase.from('destinations').delete().eq('id', safeId);
    }
  };

  const toggleFeatured = (id: string) => {
    if (!isAdmin) return;
    const target = destinations.find((d) => d.id === id);
    if (!target) return;
    const nextDest: Destination = { ...target, isFeatured: !target.isFeatured };
    setDestinations((prev) =>
      prev.map((d) => (d.id === id ? nextDest : d)),
    );
    void persistAdminOverride(nextDest);
  };

  const resetCatalog = () => {
    if (!isAdmin) return;
    setDestinations(resetDestinationsToSeed());
  };

  const toggleFavourite = (id: string) => {
    const safeId = sanitizeFirestoreId(id);
    const exists = favouriteIds.includes(id);
    setFavouriteIds((prev) =>
      exists ? prev.filter((fid) => fid !== id) : [...prev, id],
    );

    if (supabase && user && user.emailVerified) {
      if (exists) {
        void supabase
          .from('favourites')
          .delete()
          .eq('owner_id', user.uid)
          .eq('destination_id', safeId)
          .then(({ error }) => {
            if (error) {
              setAuthError(reportSupabaseError(error, OperationType.DELETE, `favourites/${safeId}`));
            }
          });
      } else {
        void supabase
          .from('favourites')
          .upsert({ owner_id: user.uid, destination_id: safeId })
          .then(({ error }) => {
            if (error) {
              setAuthError(reportSupabaseError(error, OperationType.CREATE, `favourites/${safeId}`));
            }
          });
      }
    }
  };

  const isFavourite = (id: string) => favouriteIds.includes(id);

  const addTrip = (trip: SavedTrip) => {
    setTrips((prev) => [trip, ...prev]);
  };

  const addDestinationToTrip = (destinationId: string) => {
    const dest = destinations.find((d) => d.id === destinationId);
    if (!dest) return;
    setTrips((prev) => {
      const existingPlanning = prev.find((t) => t.status === 'Planning');
      if (existingPlanning) {
        if (existingPlanning.destinationIds.includes(destinationId)) return prev;
        return prev.map((t) =>
          t.id === existingPlanning.id
            ? { ...t, destinationIds: [...t.destinationIds, destinationId] }
            : t,
        );
      }
      return [
        {
          id: `trip-${Date.now()}`,
          title: `${dest.state} Journey`,
          destinationIds: [destinationId],
          travellers: 2,
          budgetLevel: 'Moderate',
          status: 'Planning',
          notes: `Created by adding ${dest.name}.`,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ];
    });
  };

  const updateTripStatus = (tripId: string, status: SavedTrip['status']) => {
    setTrips((prev) => prev.map((t) => (t.id === tripId ? { ...t, status } : t)));
  };

  const deleteTrip = (tripId: string) => {
    setTrips((prev) => prev.filter((t) => t.id !== tripId));
  };

  const saveJourney = (journey: SavedJourney) => {
    const safeId = sanitizeFirestoreId(journey.id);
    const normalized = { ...journey, id: safeId, updatedAt: new Date().toISOString() };
    const exists = journeys.some((j) => j.id === safeId);

    setJourneys((prev) =>
      exists
        ? prev.map((j) => (j.id === safeId ? normalized : j))
        : [normalized, ...prev],
    );

    if (supabase && user && user.emailVerified) {
      const row = serializeJourneyRow(user.uid, normalized);
      void supabase
        .from('journeys')
        .upsert(row)
        .then(({ error }) => {
          if (error) {
            setAuthError(reportSupabaseError(error, OperationType.WRITE, `journeys/${safeId}`));
          }
        });
    }
  };

  const duplicateJourney = (journeyId: string): SavedJourney | null => {
    const original = journeys.find((j) => j.id === journeyId);
    if (!original) return null;
    const now = new Date().toISOString();
    const clone: SavedJourney = {
      ...original,
      id: `journey-${Date.now()}`,
      title: `${original.title} (Copy)`,
      status: 'Draft',
      createdAt: now,
      updatedAt: now,
    };
    saveJourney(clone);
    return clone;
  };

  const updateJourneyStatus = (journeyId: string, status: SavedJourney['status']) => {
    const existing = journeys.find((j) => j.id === journeyId);
    if (!existing) return;
    saveJourney({ ...existing, status });
  };

  const deleteJourney = (journeyId: string) => {
    setJourneys((prev) => prev.filter((j) => j.id !== journeyId));
    if (supabase && user && user.emailVerified) {
      const safeId = sanitizeFirestoreId(journeyId);
      void supabase
        .from('journeys')
        .delete()
        .eq('id', safeId)
        .eq('owner_id', user.uid)
        .then(({ error }) => {
          if (error) {
            setAuthError(reportSupabaseError(error, OperationType.DELETE, `journeys/${safeId}`));
          }
        });
    }
  };

  const submitSuggestion = (input: Omit<DestinationSuggestion, 'id' | 'status' | 'createdAt'>) => {
    const id = `sug-${Date.now()}`;
    const item: DestinationSuggestion = {
      ...input,
      id,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    setSuggestions((prev) => [item, ...prev]);

    if (supabase && user && user.emailVerified) {
      const valid = suggestionWriteSchema.safeParse({
        authorId: user.uid,
        name: clampStr(input.name, 120),
        state: clampStr(input.state, 80),
        district: clampStr(input.district, 80),
        city: clampStr(input.city, 80),
        category: clampStr(input.category, 50),
        description: clampStr(input.description, LIMITS.suggestionDescMax),
        sourceNote: clampStr(input.sourceNote, 300),
        status: 'pending',
      });
      if (valid.success) {
        void supabase
          .from('suggestions')
          .insert({
            id,
            author_id: user.uid,
            name: valid.data.name,
            state: valid.data.state,
            district: valid.data.district,
            city: valid.data.city,
            category: valid.data.category,
            description: valid.data.description,
            source_note: valid.data.sourceNote,
            status: 'pending',
          })
          .then(({ error }) => {
            if (error) {
              setAuthError(reportSupabaseError(error, OperationType.CREATE, `suggestions/${id}`));
            }
          });
      }
    }
  };

  const approveSuggestion = (suggestionId: string) => {
    if (!isAdmin) return;
    const item = suggestions.find((s) => s.id === suggestionId);
    if (!item) return;
    const slug = `${slugifyDestinationName(item.name)}-${Date.now().toString().slice(-4)}`;
    const newDest: Destination = {
      id: slug,
      slug,
      name: item.name,
      country: 'India',
      state: item.state,
      district: item.district,
      city: item.city,
      region: 'South India',
      category: item.category,
      type: 'Heritage',
      shortDescription: item.description.slice(0, 140),
      description: item.description,
      latitude: item.latitude ?? 20.5937,
      longitude: item.longitude ?? 78.9629,
      popularityScore: 70,
      isFeatured: false,
      isTrending: false,
      isHiddenGem: true,
      galleryUrls: [],
      attractions: [item.name],
      nearbyIds: [],
      travelTips: ['Verify official entry details and visiting hours locally before travelling.'],
      tags: ['community', item.state.toLowerCase()],
      visitingInfo: {
        bestSeason: 'October–March',
        idealDuration: 'Half day',
        openingNote: 'Confirm current hours locally.',
        entryFeeNote: 'Confirm current fee policy locally.',
        officialSourceLabel: item.sourceNote || 'Community Submission (Pending official verification)',
      },
      verificationStatus: 'pending-local-check',
      sourceName: item.sourceNote || 'Community Submission',
    };
    setDestinations((prev) => [newDest, ...prev]);
    setSuggestions((prev) =>
      prev.map((s) => (s.id === suggestionId ? { ...s, status: 'approved' } : s)),
    );
    if (supabase && user?.emailVerified) {
      void persistAdminOverride(newDest);
      void supabase
        .from('suggestions')
        .update({ status: 'approved' })
        .eq('id', sanitizeFirestoreId(suggestionId))
        .then(({ error }) => {
          if (error) {
            setAuthError(reportSupabaseError(error, OperationType.UPDATE, `suggestions/${suggestionId}`));
          }
        });
    }
  };

  const rejectSuggestion = (suggestionId: string) => {
    if (!isAdmin) return;
    setSuggestions((prev) =>
      prev.map((s) => (s.id === suggestionId ? { ...s, status: 'rejected' } : s)),
    );
    if (supabase && user?.emailVerified) {
      void supabase
        .from('suggestions')
        .update({ status: 'rejected' })
        .eq('id', sanitizeFirestoreId(suggestionId))
        .then(({ error }) => {
          if (error) {
            setAuthError(reportSupabaseError(error, OperationType.UPDATE, `suggestions/${suggestionId}`));
          }
        });
    }
  };

  const updateProfile = (next: Partial<UserProfile>) => {
    const merged: UserProfile = {
      ...profile,
      ...next,
      // Prevent client-side role spoofing
      role: isAdmin ? 'admin' : 'user',
    };
    setProfile(merged);

    if (user && auth.currentUser) {
      const cleanDisplay = clampStr(merged.name || 'TravelMate User', LIMITS.displayNameMax);
      const httpsPhoto =
        next.photoUrl && next.photoUrl.startsWith('https://')
          ? clampStr(next.photoUrl, LIMITS.urlMax)
          : undefined;
      try {
        if (next.photoUrl !== undefined) {
          if (next.photoUrl) {
            localStorage.setItem(`tm_avatar_${user.uid}`, next.photoUrl);
          } else {
            localStorage.removeItem(`tm_avatar_${user.uid}`);
          }
        }
        if (next.phone !== undefined) {
          if (next.phone.trim()) {
            localStorage.setItem(`tm_phone_${user.uid}`, next.phone.trim());
          } else {
            localStorage.removeItem(`tm_phone_${user.uid}`);
          }
        }
        if (next.email !== undefined) {
          localStorage.setItem(`tm_email_${user.uid}`, next.email.trim());
        }
      } catch {
        // ignore storage errors
      }
      void updateFirebaseProfile(auth.currentUser, {
        displayName: cleanDisplay,
        ...(httpsPhoto ? { photoURL: httpsPhoto } : next.photoUrl === '' ? { photoURL: '' } : {}),
      }).catch(() => {
        // Non-fatal if Firebase profile update is transiently unavailable
      });

      if (supabase && user.emailVerified && next.photoUrl !== undefined && user.email) {
        void supabase.from('user_private_info').upsert({
          owner_id: user.uid,
          email: user.email,
          photo_url: httpsPhoto ?? '',
        });
      }
    }

    if (supabase && user && user.emailVerified) {
      void supabase
        .from('user_profiles')
        .upsert({
          owner_id: user.uid,
          display_name: clampStr(merged.name || 'TravelMate User', LIMITS.displayNameMax),
          home_city: clampStr(merged.homeCity, LIMITS.cityMax),
          preferred_style: merged.preferredStyle,
        })
        .then(({ error }) => {
          if (error) {
            setAuthError(reportSupabaseError(error, OperationType.UPDATE, `user_profiles/${user.uid}`));
          }
        });
    }
  };

  const updatePreferences = (next: Partial<UserPreferences>) => {
    const merged: UserPreferences = {
      ...preferences,
      ...next,
    };
    setPreferences(merged);

    if (supabase && user && user.emailVerified) {
      const valid = userPreferencesWriteSchema.safeParse({
        ownerId: user.uid,
        preferredCategories: merged.preferredCategories.slice(0, LIMITS.maxCategories),
        interests: merged.interests.slice(0, LIMITS.maxInterests),
        budgetLevel: merged.budgetLevel,
        preferredDurationDays: Math.max(1, Math.min(30, Math.round(merged.preferredDurationDays))),
        preferredRegion: clampStr(merged.preferredRegion, 60),
        travelStyle: merged.travelStyle,
        personalizationEnabled: Boolean(merged.personalizationEnabled),
      });
      if (valid.success) {
        void supabase
          .from('user_preferences')
          .upsert({
            owner_id: user.uid,
            preferred_categories: valid.data.preferredCategories,
            interests: valid.data.interests,
            budget_level: valid.data.budgetLevel,
            preferred_duration_days: valid.data.preferredDurationDays,
            preferred_region: valid.data.preferredRegion,
            travel_style: valid.data.travelStyle,
            personalization_enabled: valid.data.personalizationEnabled,
          })
          .then(({ error }) => {
            if (error) {
              setAuthError(reportSupabaseError(error, OperationType.WRITE, `user_preferences/${user.uid}`));
            }
          });
      }
    }
  };

  return (
    <AppStateContext.Provider
      value={{
        user,
        authReady,
        authLoading,
        authError,
        isAdmin,
        adminVerifying,
        verifyAdminSession,
        syncStatus,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        reloadUserSession,
        signOutUser,
        clearAuthError,
        authModalOpen,
        authModalMode,
        authModalReason,
        authModalRedirectTo,
        openAuthModal,
        closeAuthModal,
        destinations,
        addDestination,
        updateDestination,
        deleteDestination,
        toggleFeatured,
        resetCatalog,
        favouriteIds,
        toggleFavourite,
        isFavourite,
        trips,
        addTrip,
        addDestinationToTrip,
        updateTripStatus,
        deleteTrip,
        journeys,
        saveJourney,
        duplicateJourney,
        updateJourneyStatus,
        deleteJourney,
        suggestions,
        submitSuggestion,
        approveSuggestion,
        rejectSuggestion,
        profile,
        updateProfile,
        preferences,
        updatePreferences,
      }}
    >
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateValue {
  const ctx = useContext(AppStateContext);
  if (!ctx) {
    throw new Error('useAppState must be used within AppStateProvider');
  }
  return ctx;
}
