export type DestinationCategoryId =
  | 'temples-spiritual'
  | 'beaches-islands'
  | 'historical-monuments'
  | 'forts-palaces'
  | 'waterfalls'
  | 'hill-stations'
  | 'mountains-valleys'
  | 'forests-parks'
  | 'adventure'
  | 'museums'
  | 'attractions'
  | 'wildlife'
  | 'lakes-rivers'
  | 'shopping'
  | 'food-streets'
  | 'amusement-parks'
  | 'hidden-gems';

export type DestinationType =
  | 'Heritage'
  | 'Spiritual'
  | 'Nature'
  | 'Coastal'
  | 'Urban'
  | 'Adventure'
  | 'Leisure';

export type VerificationStatus = 'verified-overview' | 'pending-local-check';

export type ContentStatus = 'published' | 'draft';

export type BackupStatus = 'backed_up' | 'pending' | 'external' | 'missing' | 'broken';

export interface LocalizedPlaceText {
  name?: string;
  shortDescription?: string;
  description?: string;
  locationName?: string;
  travelTips?: string[];
  visitingNote?: string;
}

export interface ImageAssetMeta {
  url: string;
  attribution?: string;
  license?: string;
  backupStatus: BackupStatus;
  backupUrl?: string;
  lastCheckedAt?: string;
}

export interface ImageBackupRecord {
  id: string;
  entityType: 'destination' | 'attraction';
  entityId: string;
  entityName: string;
  originalUrl: string;
  backupUrl: string;
  attribution: string;
  license: string;
  backupStatus: BackupStatus;
  notes: string;
  updatedBy: string;
  updatedAt: string;
}

export interface Attraction {
  id: string;
  parentDestinationId: string;
  name: string;
  category: DestinationCategoryId;
  shortDescription: string;
  description: string;
  country: string;
  state: string;
  district?: string;
  city: string;
  locationName: string;
  latitude: number;
  longitude: number;
  placeId?: string;
  imageUrl?: string;
  galleryUrls: string[];
  imageMeta?: ImageAssetMeta;
  bestVisitingTime?: string;
  entryFeeNote?: string;
  visitingNote?: string;
  displayOrder: number;
  status: ContentStatus;
  translations?: Record<string, LocalizedPlaceText>;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface VisitingInfo {
  bestSeason: string;
  idealDuration: string;
  openingNote: string;
  entryFeeNote: string;
  officialSourceLabel: string;
  officialSourceUrl?: string;
}

export interface Destination {
  id: string;
  slug: string;
  name: string;
  country: string;
  state: string;
  district?: string;
  city: string;
  region: 'South India' | 'North India' | 'West India' | 'East India' | 'Central India' | 'Northeast India';
  category: DestinationCategoryId;
  type: DestinationType;
  shortDescription: string;
  description: string;
  latitude: number;
  longitude: number;
  placeId?: string;
  popularityScore: number;
  isFeatured: boolean;
  isTrending: boolean;
  isHiddenGem: boolean;
  status?: ContentStatus;
  imageUrl?: string;
  galleryUrls: string[];
  imageMeta?: ImageAssetMeta;
  tour360Url?: string;
  attractions: string[];
  nearbyIds: string[];
  travelTips: string[];
  tags: string[];
  visitingInfo: VisitingInfo;
  verificationStatus: VerificationStatus;
  sourceName?: string;
  budgetTier?: BudgetLevel;
  familyFriendly?: boolean;
  translations?: Record<string, LocalizedPlaceText>;
  createdAt?: string;
  updatedAt?: string;
  createdBy?: string;
  updatedBy?: string;
}

export interface CategoryMeta {
  id: DestinationCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export interface TravelCollection {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  filterParams: string;
  destinationIds: string[];
}

export interface ItineraryDayItem {
  timeOfDay: string;
  place: string;
  activity: string;
  duration: string;
  estimatedCostNote: string;
  tip: string;
}

export interface ItineraryDay {
  day: number;
  title: string;
  summary: string;
  items: ItineraryDayItem[];
}

export interface GeneratedItinerary {
  id: string;
  title: string;
  destinationName: string;
  startingLocation: string;
  daysCount: number;
  travellers: number;
  budgetLevel: string;
  estimatedBudgetSummary: string;
  days: ItineraryDay[];
  nearbySuggestions: string[];
  alternatives: string[];
  travelNotes: string[];
  createdAt: string;
}

export interface SavedTrip {
  id: string;
  title: string;
  destinationIds: string[];
  startDate?: string;
  endDate?: string;
  travellers: number;
  budgetLevel: 'Budget' | 'Moderate' | 'Comfort' | 'Luxury';
  status: 'Planning' | 'Upcoming' | 'Completed';
  notes: string;
  itinerary?: GeneratedItinerary;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export type SeasonFilter =
  | 'all'
  | 'winter'
  | 'summer'
  | 'monsoon'
  | 'post-monsoon'
  | 'year-round'
  | 'jan'
  | 'feb'
  | 'mar'
  | 'apr'
  | 'may'
  | 'jun'
  | 'jul'
  | 'aug'
  | 'sep'
  | 'oct'
  | 'nov'
  | 'dec';

export type BudgetFilter = 'all' | 'free-noted' | BudgetLevel;

export interface DestinationFilters {
  query: string;
  country: string;
  category: DestinationCategoryId | 'all';
  state: string;
  city: string;
  region: string;
  type: DestinationType | 'all';
  season: SeasonFilter;
  budget: BudgetFilter;
  interest: string;
  onlyHiddenGems: boolean;
  onlyTrending: boolean;
  onlyFavourites: boolean;
  sortBy: 'popular' | 'relevance' | 'name-asc' | 'name-desc' | 'state';
}

export type UserRole = 'user' | 'admin';
export type BudgetLevel = 'Budget' | 'Moderate' | 'Comfort' | 'Luxury';
export type TravelStyle = 'Solo' | 'Couple' | 'Family' | 'Friends' | 'Student' | 'Balanced';

export interface UserProfile {
  name: string;
  email: string;
  homeCity: string;
  preferredStyle: 'Balanced' | 'Cultural' | 'Nature' | 'Relaxed';
  isDemoMode: boolean;
  uid?: string;
  photoUrl?: string;
  phone?: string;
  phoneVerified?: boolean;
  role?: UserRole;
  emailVerified?: boolean;
}

export interface UserPreferences {
  preferredCategories: DestinationCategoryId[];
  interests: string[];
  budgetLevel: BudgetLevel;
  preferredDurationDays: number;
  preferredRegion: string;
  travelStyle: TravelStyle;
  personalizationEnabled: boolean;
  updatedAt?: string;
}

export interface DestinationSuggestion {
  id: string;
  name: string;
  state: string;
  district: string;
  city: string;
  category: DestinationCategoryId;
  description: string;
  latitude?: number;
  longitude?: number;
  submittedBy: string;
  sourceNote: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export type PlaceSuggestionStatus = 'pending' | 'approved' | 'rejected' | 'duplicate';

export interface SuggestedAttraction {
  id: string;
  name: string;
  category: DestinationCategoryId;
  shortDescription: string;
  locationName: string;
  latitude: number;
  longitude: number;
  bestVisitingTime: string;
  imageUrl: string;
}

export interface PlaceSuggestion {
  suggestionId: string;
  placeName: string;
  category: DestinationCategoryId;
  description: string;
  whyAdd: string;
  country: string;
  state: string;
  district: string;
  city: string;
  locationName: string;
  latitude: number;
  longitude: number;
  mapLink: string;
  submittedImageReference: string;
  optionalContactEmail: string;
  suggestedAttractions: SuggestedAttraction[];
  status: PlaceSuggestionStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminNotes: string;
  publishedDestinationId?: string;
}

export interface PlaceSuggestionDuplicateMatch {
  destinationId: string;
  name: string;
  city: string;
  state: string;
  distanceKm: number;
  reason: 'exact-name-and-city' | 'same-name' | 'nearby-similar-name';
}

export type JourneyTravelMode = 'CAR' | 'BIKE' | 'BUS' | 'TRAIN' | 'WALKING';

export interface JourneyStop {
  id: string;
  destinationId?: string;
  name: string;
  city: string;
  state: string;
  lat: number;
  lng: number;
  isMandatory: boolean;
  isCustom: boolean;
  category?: DestinationCategoryId;
  notes?: string;
}

export interface RouteLegInfo {
  fromLabel: string;
  toLabel: string;
  distanceMeters: number;
  durationMillis: number;
  source: 'google-routes' | 'straight-line-estimate';
}

export interface JourneyDayPlan {
  day: number;
  title: string;
  stops: string[];
  notes: string;
}

export interface SavedJourney {
  id: string;
  title: string;
  startLocation: JourneyStop;
  endLocation: JourneyStop;
  intermediateStops: JourneyStop[];
  startDate: string;
  daysCount: number;
  travellers: number;
  travelMode: JourneyTravelMode;
  totalBudgetInr: number;
  interests: string[];
  status: 'Draft' | 'Planned' | 'Completed';
  totalDistanceKm?: number;
  totalDurationMinutes?: number;
  legs?: RouteLegInfo[];
  dayPlan?: JourneyDayPlan[];
  notes: string;
  aiExplanation?: string;
  routeSource?: 'google-routes' | 'straight-line-estimate';
  createdAt: string;
  updatedAt: string;
}

// ---------------------------------------------------------------------------
// Shared Phase 1 Foundation Models for Phases 2–7
// ---------------------------------------------------------------------------
export interface BudgetCategoryBreakdown {
  accommodation: number;
  food: number;
  transportation: number;
  activities: number;
  other: number;
}

export interface BudgetPlan extends BudgetCategoryBreakdown {
  id: string;
  ownerId: string;
  title: string;
  startingLocation: string;
  destinationNames: string[];
  travellers: number;
  daysCount: number;
  currency: string;
  actuals?: Partial<BudgetCategoryBreakdown>;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type GroupTripRole = 'organizer' | 'participant';

export interface GroupTrip {
  id: string;
  organizerId: string;
  title: string;
  startingLocation: string;
  startDate: string;
  endDate: string;
  status: 'Planning' | 'Upcoming' | 'Completed';
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroupTripMember {
  userId: string;
  displayName: string;
  role: GroupTripRole;
  joinedAt: string;
}

export type ExpenseCategory =
  | 'Accommodation'
  | 'Food'
  | 'Transportation'
  | 'Tickets'
  | 'Shopping'
  | 'Activities'
  | 'Other';

export type ExpenseSplitMode = 'equal' | 'custom' | 'percentage';

export interface GroupExpense {
  id: string;
  tripId: string;
  title: string;
  amount: number;
  currency: string;
  category: ExpenseCategory;
  date: string;
  paidByUserId: string;
  createdBy?: string;
  splitMode: ExpenseSplitMode;
  participantIds: string[];
  customShares?: Record<string, number>;
  notes?: string;
  createdAt: string;
}

export interface WeatherDailyForecast {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  precipitationProbabilityMax: number | null;
  weatherCode: number;
  conditionLabel: string;
}

export interface WeatherSnapshot {
  latitude: number;
  longitude: number;
  timezone: string;
  fetchedAt: string;
  sourceAttribution: 'Weather data by Open-Meteo.com';
  current?: {
    temperatureC: number;
    windSpeedKmh: number;
    weatherCode: number;
    conditionLabel: string;
    observedAt: string;
  };
  daily: WeatherDailyForecast[];
}
