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
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile as updateFirebaseProfile,
  type User,
} from 'firebase/auth';
import { mapFirebaseAuthError, type AuthModalMode } from './authGate';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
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
  db,
  googleProvider,
  OperationType,
  reportFirestoreError,
  testFirestoreConnection,
} from '../../lib/firebase';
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
  syncStatus: SyncStatus;
  signInWithGoogle: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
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

function serializeJourneyForFirestore(uid: string, j: SavedJourney) {
  return {
    ownerId: uid,
    title: clampStr(j.title, LIMITS.titleMax) || 'Untitled Journey',
    startDate: clampStr(j.startDate, 32),
    daysCount: Math.max(1, Math.min(30, Math.round(j.daysCount || 1))),
    travellers: Math.max(1, Math.min(50, Math.round(j.travellers || 1))),
    travelMode: j.travelMode,
    totalBudgetInr: Math.max(0, Math.min(10000000, Number(j.totalBudgetInr || 0))),
    status: j.status,
    notes: clampStr(j.notes, LIMITS.notesMax),
    startLocation: j.startLocation,
    endLocation: j.endLocation,
    intermediateStops: (j.intermediateStops ?? []).slice(0, LIMITS.maxIntermediateStops),
    interests: (j.interests ?? []).slice(0, 10).map((s) => clampStr(s, 60)),
    ...(typeof j.totalDistanceKm === 'number' ? { totalDistanceKm: Math.max(0, j.totalDistanceKm) } : {}),
    ...(typeof j.totalDurationMinutes === 'number' ? { totalDurationMinutes: Math.max(0, j.totalDurationMinutes) } : {}),
    ...(j.routeSource ? { routeSource: j.routeSource } : {}),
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
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');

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
        notes: 'Starter saved trip (local). Sign in to sync journeys & favourites to Cloud Firestore.',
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

  // Startup connection validation
  useEffect(() => {
    void testFirestoreConnection();
  }, []);

  // Load bounded destination overrides/records (published for visitors, all for verified admins)
  useEffect(() => {
    let active = true;
    async function loadOverrides() {
      try {
        const q = isAdmin
          ? query(collection(db, 'destinations'), limit(100))
          : query(collection(db, 'destinations'), where('status', '==', 'published'), limit(100));
        const snap = await getDocs(q);
        if (!active || snap.empty) return;
        const patchById = new Map<string, Partial<Destination>>();
        snap.forEach((docSnap) => {
          const data = docSnap.data();
          const created =
            data.createdAt && typeof data.createdAt.toDate === 'function'
              ? data.createdAt.toDate().toISOString()
              : undefined;
          const updated =
            data.updatedAt && typeof data.updatedAt.toDate === 'function'
              ? data.updatedAt.toDate().toISOString()
              : undefined;
          patchById.set(docSnap.id, {
            id: docSnap.id,
            slug: docSnap.id,
            name: typeof data.name === 'string' ? data.name : undefined,
            country: typeof data.country === 'string' ? data.country : undefined,
            state: typeof data.state === 'string' ? data.state : undefined,
            district: typeof data.district === 'string' ? data.district : undefined,
            city: typeof data.city === 'string' ? data.city : undefined,
            region: typeof data.region === 'string' ? (data.region as Destination['region']) : undefined,
            category: typeof data.category === 'string' ? (data.category as DestinationCategoryId) : undefined,
            type: typeof data.type === 'string' ? (data.type as Destination['type']) : undefined,
            shortDescription: typeof data.shortDescription === 'string' ? data.shortDescription : undefined,
            description: typeof data.description === 'string' && data.description.length > 0 ? data.description : undefined,
            latitude: typeof data.latitude === 'number' ? data.latitude : undefined,
            longitude: typeof data.longitude === 'number' ? data.longitude : undefined,
            placeId: typeof data.placeId === 'string' ? data.placeId : undefined,
            imageUrl: typeof data.imageUrl === 'string' && data.imageUrl.length > 0 ? data.imageUrl : undefined,
            galleryUrls: Array.isArray(data.galleryUrls)
              ? data.galleryUrls.filter((u): u is string => typeof u === 'string' && u.length > 0)
              : undefined,
            travelTips: Array.isArray(data.travelTips)
              ? data.travelTips.filter((u): u is string => typeof u === 'string' && u.length > 0)
              : undefined,
            isFeatured: typeof data.isFeatured === 'boolean' ? data.isFeatured : undefined,
            status: data.status === 'draft' ? 'draft' : 'published',
            translations:
              data.translations && typeof data.translations === 'object'
                ? (data.translations as Destination['translations'])
                : undefined,
            createdAt: created,
            updatedAt: updated,
            visitingInfo:
              data.bestSeason || data.idealDuration || data.openingNote || data.entryFeeNote || data.officialSourceLabel
                ? {
                    bestSeason: typeof data.bestSeason === 'string' && data.bestSeason ? data.bestSeason : 'October–March',
                    idealDuration: typeof data.idealDuration === 'string' && data.idealDuration ? data.idealDuration : '1–2 days',
                    openingNote: typeof data.openingNote === 'string' && data.openingNote ? data.openingNote : 'Confirm current hours locally.',
                    entryFeeNote: typeof data.entryFeeNote === 'string' && data.entryFeeNote ? data.entryFeeNote : 'Confirm current fee policy locally.',
                    officialSourceLabel:
                      typeof data.officialSourceLabel === 'string' && data.officialSourceLabel
                        ? data.officialSourceLabel
                        : 'TravelMate AI Admin',
                  }
                : undefined,
          });
        });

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

  // Subscribe to Firebase Auth & hydrate Firestore state securely
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setUser(fbUser);

      if (!fbUser) {
        setIsAdmin(false);
        setSyncStatus('local');
        setProfile(readJson<UserProfile>(PROFILE_KEY, DEFAULT_PROFILE));
        setAuthReady(true);
        return;
      }

      setSyncStatus('syncing');
      const uid = fbUser.uid;
      const verified = fbUser.emailVerified;
      const bootstrapAdmin = Boolean(
        verified && fbUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
      );

      let adminFlag = bootstrapAdmin;
      if (!adminFlag && verified) {
        try {
          const adminDoc = await getDoc(doc(db, 'admins', uid));
          adminFlag = adminDoc.exists();
        } catch {
          adminFlag = false;
        }
      }
      setIsAdmin(adminFlag);

      try {
        // 1. User profile doc (non-PII)
        const userRef = doc(db, 'users', uid);
        const userSnap = await getDoc(userRef);
        const fallbackDisplay = clampStr(fbUser.displayName || 'TravelMate User', LIMITS.displayNameMax);

        if (userSnap.exists()) {
          const d = userSnap.data();
          setProfile({
            uid,
            name: typeof d.displayName === 'string' ? d.displayName : fallbackDisplay,
            email: fbUser.email ?? '',
            photoUrl: fbUser.photoURL ?? undefined,
            homeCity: typeof d.homeCity === 'string' ? d.homeCity : 'Hyderabad',
            preferredStyle:
              d.preferredStyle === 'Cultural' ||
              d.preferredStyle === 'Nature' ||
              d.preferredStyle === 'Relaxed'
                ? d.preferredStyle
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
          await setDoc(userRef, {
            ...validProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          setProfile({
            uid,
            name: validProfile.displayName,
            email: fbUser.email ?? '',
            photoUrl: fbUser.photoURL ?? undefined,
            homeCity: validProfile.homeCity,
            preferredStyle: validProfile.preferredStyle,
            role: adminFlag ? 'admin' : 'user',
            emailVerified: verified,
            isDemoMode: false,
          });
        }

        // 2. Isolated PII doc (/users/{uid}/private/info)
        if (verified && fbUser.email) {
          const privateRef = doc(db, 'users', uid, 'private', 'info');
          const privateSnap = await getDoc(privateRef);
          const photo = fbUser.photoURL && fbUser.photoURL.startsWith('https://') ? fbUser.photoURL : '';
          const validPrivate = userPrivateInfoSchema.safeParse({
            ownerId: uid,
            email: fbUser.email,
            photoUrl: photo,
          });
          if (validPrivate.success && !privateSnap.exists()) {
            await setDoc(privateRef, {
              ...validPrivate.data,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        // 3. Preferences
        const prefsRef = doc(db, 'users', uid, 'preferences', 'travel');
        const prefsSnap = await getDoc(prefsRef);
        if (prefsSnap.exists()) {
          const p = prefsSnap.data();
          setPreferences({
            preferredCategories: Array.isArray(p.preferredCategories)
              ? (p.preferredCategories as DestinationCategoryId[])
              : [],
            interests: Array.isArray(p.interests) ? (p.interests as string[]) : [],
            budgetLevel: p.budgetLevel ?? 'Moderate',
            preferredDurationDays: typeof p.preferredDurationDays === 'number' ? p.preferredDurationDays : 3,
            preferredRegion: typeof p.preferredRegion === 'string' ? p.preferredRegion : '',
            travelStyle: p.travelStyle ?? 'Balanced',
            personalizationEnabled: typeof p.personalizationEnabled === 'boolean' ? p.personalizationEnabled : true,
          });
        }

        // 4. Favourites (bounded)
        const favsSnap = await getDocs(
          query(collection(db, 'users', uid, 'favourites'), where('ownerId', '==', uid), limit(100)),
        );
        const cloudFavs: string[] = [];
        favsSnap.forEach((f) => {
          const id = f.data().destinationId;
          if (typeof id === 'string') cloudFavs.push(id);
        });
        setFavouriteIds(cloudFavs);

        // 5. Saved Journeys (bounded)
        const journeysSnap = await getDocs(
          query(collection(db, 'users', uid, 'journeys'), where('ownerId', '==', uid), limit(50)),
        );
        const cloudJourneys: SavedJourney[] = [];
        journeysSnap.forEach((jSnap) => {
          const d = jSnap.data();
          const created =
            d.createdAt && typeof d.createdAt.toDate === 'function'
              ? d.createdAt.toDate().toISOString()
              : new Date().toISOString();
          const updated =
            d.updatedAt && typeof d.updatedAt.toDate === 'function'
              ? d.updatedAt.toDate().toISOString()
              : created;
          cloudJourneys.push({
            id: jSnap.id,
            title: String(d.title ?? 'Untitled Journey'),
            startLocation: d.startLocation,
            endLocation: d.endLocation,
            intermediateStops: Array.isArray(d.intermediateStops) ? d.intermediateStops : [],
            startDate: String(d.startDate ?? ''),
            daysCount: Number(d.daysCount ?? 1),
            travellers: Number(d.travellers ?? 1),
            travelMode: d.travelMode ?? 'CAR',
            totalBudgetInr: Number(d.totalBudgetInr ?? 0),
            interests: Array.isArray(d.interests) ? d.interests : [],
            status: d.status ?? 'Draft',
            notes: String(d.notes ?? ''),
            totalDistanceKm: typeof d.totalDistanceKm === 'number' ? d.totalDistanceKm : undefined,
            totalDurationMinutes: typeof d.totalDurationMinutes === 'number' ? d.totalDurationMinutes : undefined,
            routeSource: d.routeSource,
            createdAt: created,
            updatedAt: updated,
          });
        });
        setJourneys(cloudJourneys);

        // 6. Suggestions (admin gets bounded queue; users get their own)
        const sugQuery = adminFlag
          ? query(collection(db, 'suggestions'), limit(100))
          : query(collection(db, 'suggestions'), where('authorId', '==', uid), limit(50));
        const sugSnap = await getDocs(sugQuery);
        const cloudSuggestions: DestinationSuggestion[] = [];
        sugSnap.forEach((s) => {
          const d = s.data();
          cloudSuggestions.push({
            id: s.id,
            name: String(d.name ?? ''),
            state: String(d.state ?? ''),
            district: String(d.district ?? ''),
            city: String(d.city ?? ''),
            category: (d.category as DestinationCategoryId) ?? 'attractions',
            description: String(d.description ?? ''),
            submittedBy: String(d.authorId ?? uid),
            sourceNote: String(d.sourceNote ?? ''),
            status: d.status ?? 'pending',
            createdAt:
              d.createdAt && typeof d.createdAt.toDate === 'function'
                ? d.createdAt.toDate().toISOString()
                : new Date().toISOString(),
          });
        });
        setSuggestions(cloudSuggestions);

        setSyncStatus('cloud');
      } catch (err) {
        console.error('Failed to hydrate Firestore user session:', err);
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
    try {
      await signInWithPopup(auth, googleProvider);
      return true;
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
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
      if (!user || !isAdmin || !user.emailVerified) return;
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
      try {
        const cleanData = Object.fromEntries(
          Object.entries(valid.data).filter(([, value]) => value !== undefined),
        );
        await setDoc(
          doc(db, 'destinations', safeId),
          {
            ...cleanData,
            updatedAt: serverTimestamp(),
          },
          { merge: true },
        );
      } catch (err) {
        setAuthError(reportFirestoreError(err, OperationType.WRITE, `destinations/${safeId}`));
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
    if (user?.emailVerified) {
      const safeId = sanitizeFirestoreId(id);
      void deleteDoc(doc(db, 'destinations', safeId)).catch(() => {
        // Seed-only items may not have a Firestore override doc yet
      });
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

    if (user && user.emailVerified) {
      const ref = doc(db, 'users', user.uid, 'favourites', safeId);
      if (exists) {
        void deleteDoc(ref).catch((err) =>
          setAuthError(reportFirestoreError(err, OperationType.DELETE, `users/${user.uid}/favourites/${safeId}`)),
        );
      } else {
        void setDoc(ref, {
          ownerId: user.uid,
          destinationId: safeId,
          createdAt: serverTimestamp(),
        }).catch((err) =>
          setAuthError(reportFirestoreError(err, OperationType.CREATE, `users/${user.uid}/favourites/${safeId}`)),
        );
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

    if (user && user.emailVerified) {
      const ref = doc(db, 'users', user.uid, 'journeys', safeId);
      const payload = serializeJourneyForFirestore(user.uid, normalized);
      if (exists) {
        void updateDoc(ref, {
          ...payload,
          updatedAt: serverTimestamp(),
        }).catch(async (err) => {
          const code = (err as { code?: string })?.code ?? '';
          if (code === 'not-found') {
            try {
              await setDoc(ref, {
                ...payload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              return;
            } catch (createErr) {
              setAuthError(reportFirestoreError(createErr, OperationType.CREATE, `users/${user.uid}/journeys/${safeId}`));
              return;
            }
          }
          setAuthError(reportFirestoreError(err, OperationType.UPDATE, `users/${user.uid}/journeys/${safeId}`));
        });
      } else {
        void setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          setAuthError(reportFirestoreError(err, OperationType.CREATE, `users/${user.uid}/journeys/${safeId}`)),
        );
      }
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
    if (user && user.emailVerified) {
      const safeId = sanitizeFirestoreId(journeyId);
      void deleteDoc(doc(db, 'users', user.uid, 'journeys', safeId)).catch((err) =>
        setAuthError(reportFirestoreError(err, OperationType.DELETE, `users/${user.uid}/journeys/${safeId}`)),
      );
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

    if (user && user.emailVerified) {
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
        void setDoc(doc(db, 'suggestions', id), {
          ...valid.data,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }).catch((err) =>
          setAuthError(reportFirestoreError(err, OperationType.CREATE, `suggestions/${id}`)),
        );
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
    if (user?.emailVerified) {
      void persistAdminOverride(newDest);
      void updateDoc(doc(db, 'suggestions', sanitizeFirestoreId(suggestionId)), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        setAuthError(reportFirestoreError(err, OperationType.UPDATE, `suggestions/${suggestionId}`)),
      );
    }
  };

  const rejectSuggestion = (suggestionId: string) => {
    if (!isAdmin) return;
    setSuggestions((prev) =>
      prev.map((s) => (s.id === suggestionId ? { ...s, status: 'rejected' } : s)),
    );
    if (user?.emailVerified) {
      void updateDoc(doc(db, 'suggestions', sanitizeFirestoreId(suggestionId)), {
        status: 'rejected',
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        setAuthError(reportFirestoreError(err, OperationType.UPDATE, `suggestions/${suggestionId}`)),
      );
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

    if (user && user.emailVerified) {
      const ref = doc(db, 'users', user.uid);
      void updateDoc(ref, {
        displayName: clampStr(merged.name || 'TravelMate User', LIMITS.displayNameMax),
        homeCity: clampStr(merged.homeCity, LIMITS.cityMax),
        preferredStyle: merged.preferredStyle,
        updatedAt: serverTimestamp(),
      }).catch((err) =>
        setAuthError(reportFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`)),
      );
    }
  };

  const updatePreferences = (next: Partial<UserPreferences>) => {
    const merged: UserPreferences = {
      ...preferences,
      ...next,
    };
    setPreferences(merged);

    if (user && user.emailVerified) {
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
        void setDoc(
          doc(db, 'users', user.uid, 'preferences', 'travel'),
          { ...valid.data, updatedAt: serverTimestamp() },
          { merge: true },
        ).catch((err) =>
          setAuthError(reportFirestoreError(err, OperationType.WRITE, `users/${user.uid}/preferences/travel`)),
        );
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
        syncStatus,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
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
