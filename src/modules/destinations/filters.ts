import type {
  BudgetFilter,
  BudgetLevel,
  Destination,
  DestinationCategoryId,
  DestinationFilters,
  SeasonFilter,
} from '../../types/domain';

export const DEFAULT_FILTERS: DestinationFilters = {
  query: '',
  country: 'all',
  category: 'all',
  state: 'all',
  city: 'all',
  region: 'all',
  type: 'all',
  season: 'all',
  budget: 'all',
  interest: 'all',
  onlyHiddenGems: false,
  onlyTrending: false,
  onlyFavourites: false,
  sortBy: 'popular',
};

const MONTH_INDEX: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const ALL_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

export const SEASON_GROUP_MONTHS: Record<Exclude<SeasonFilter, 'all' | 'year-round'>, number[]> = {
  winter: [11, 12, 1, 2],
  summer: [3, 4, 5],
  monsoon: [6, 7, 8, 9],
  'post-monsoon': [10, 11],
  jan: [1],
  feb: [2],
  mar: [3],
  apr: [4],
  may: [5],
  jun: [6],
  jul: [7],
  aug: [8],
  sep: [9],
  oct: [10],
  nov: [11],
  dec: [12],
};

export const SEASON_FILTER_OPTIONS: Array<{ value: SeasonFilter; label: string; group: 'season' | 'month' }> = [
  { value: 'winter', label: 'Winter (Nov–Feb)', group: 'season' },
  { value: 'summer', label: 'Summer (Mar–May)', group: 'season' },
  { value: 'monsoon', label: 'Monsoon (Jun–Sep)', group: 'season' },
  { value: 'post-monsoon', label: 'Post-Monsoon (Oct–Nov)', group: 'season' },
  { value: 'year-round', label: 'Year-round destinations', group: 'season' },
  { value: 'jan', label: 'January', group: 'month' },
  { value: 'feb', label: 'February', group: 'month' },
  { value: 'mar', label: 'March', group: 'month' },
  { value: 'apr', label: 'April', group: 'month' },
  { value: 'may', label: 'May', group: 'month' },
  { value: 'jun', label: 'June', group: 'month' },
  { value: 'jul', label: 'July', group: 'month' },
  { value: 'aug', label: 'August', group: 'month' },
  { value: 'sep', label: 'September', group: 'month' },
  { value: 'oct', label: 'October', group: 'month' },
  { value: 'nov', label: 'November', group: 'month' },
  { value: 'dec', label: 'December', group: 'month' },
];

export const INTEREST_FILTER_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'unesco', label: 'UNESCO Heritage' },
  { value: 'spiritual', label: 'Spiritual & Pilgrimage' },
  { value: 'heritage', label: 'Heritage & History' },
  { value: 'nature', label: 'Hills & Nature' },
  { value: 'beaches', label: 'Beaches & Coastal' },
  { value: 'waterfalls', label: 'Waterfalls & Lakes' },
  { value: 'wildlife', label: 'Wildlife & Forests' },
  { value: 'adventure', label: 'Treks & Adventure' },
  { value: 'food-shopping', label: 'Food & Shopping' },
  { value: 'family', label: 'Family & Theme Parks' },
  { value: 'hidden-gems', label: 'Hidden Gems' },
];

export function getSeasonFilterLabel(value: SeasonFilter): string {
  return SEASON_FILTER_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function getInterestFilterLabel(value: string): string {
  return INTEREST_FILTER_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

export function getBudgetFilterLabel(value: BudgetFilter): string {
  if (value === 'free-noted') return 'Free general entry noted';
  return value;
}

/**
 * Parses natural-language best-season ranges from real catalog strings
 * (e.g. "October to March", "Oct–Feb", "June to September & October to February", "Year-round")
 * into sorted 1–12 month numbers. Returns [] if no month tokens are present.
 */
export function parseBestSeasonMonths(bestSeason: string): number[] {
  const normalized = bestSeason.trim().toLowerCase();
  if (!normalized) return [];
  if (normalized.includes('year-round') || normalized.includes('year round') || normalized.includes('all year')) {
    return [...ALL_MONTHS];
  }

  const months = new Set<number>();
  const segments = normalized.split(/[&/;,]+/);
  const monthRegex = /\b(january|february|march|april|may|june|july|august|september|october|november|december|sept|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\b/g;

  for (const segment of segments) {
    const matches = Array.from(segment.matchAll(monthRegex), (m) => MONTH_INDEX[m[1]]);
    if (matches.length === 0) continue;

    if (matches.length === 1) {
      months.add(matches[0]);
      continue;
    }

    const start = matches[0];
    const end = matches[matches.length - 1];
    if (start <= end) {
      for (let m = start; m <= end; m += 1) months.add(m);
    } else {
      for (let m = start; m <= 12; m += 1) months.add(m);
      for (let m = 1; m <= end; m += 1) months.add(m);
    }
  }

  return Array.from(months).sort((a, b) => a - b);
}

export function matchesSeasonFilter(bestSeason: string, season: SeasonFilter): boolean {
  if (season === 'all') return true;
  const destMonths = parseBestSeasonMonths(bestSeason);
  if (destMonths.length === 0) return false;
  if (season === 'year-round') {
    return destMonths.length === 12;
  }
  const targetMonths = SEASON_GROUP_MONTHS[season];
  if (!targetMonths) return true;
  return targetMonths.some((m) => destMonths.includes(m));
}

export function hasFreeEntryNoted(dest: Destination): boolean {
  return /\bfree\b/i.test(dest.visitingInfo.entryFeeNote);
}

export function matchesBudgetFilter(dest: Destination, budget: BudgetFilter): boolean {
  if (budget === 'all') return true;
  if (budget === 'free-noted') return hasFreeEntryNoted(dest);
  return dest.budgetTier === budget;
}

export function matchesInterestFilter(dest: Destination, interest: string): boolean {
  if (!interest || interest === 'all') return true;
  const tagText = dest.tags.join(' ').toLowerCase();
  const descText = `${dest.shortDescription} ${dest.description}`.toLowerCase();

  switch (interest) {
    case 'unesco':
      return tagText.includes('unesco') || descText.includes('unesco');
    case 'spiritual':
      return dest.type === 'Spiritual' || dest.category === 'temples-spiritual' || tagText.includes('temple');
    case 'heritage':
      return (
        dest.type === 'Heritage' ||
        dest.category === 'historical-monuments' ||
        dest.category === 'forts-palaces' ||
        dest.category === 'museums' ||
        tagText.includes('heritage') ||
        tagText.includes('history') ||
        tagText.includes('fort')
      );
    case 'nature':
      return (
        dest.type === 'Nature' ||
        dest.category === 'hill-stations' ||
        dest.category === 'forests-parks' ||
        dest.category === 'mountains-valleys' ||
        tagText.includes('hills') ||
        tagText.includes('nature')
      );
    case 'beaches':
      return dest.type === 'Coastal' || dest.category === 'beaches-islands' || tagText.includes('beach');
    case 'waterfalls':
      return dest.category === 'waterfalls' || dest.category === 'lakes-rivers' || tagText.includes('lake') || tagText.includes('river');
    case 'wildlife':
      return dest.category === 'wildlife' || dest.category === 'forests-parks' || tagText.includes('wildlife');
    case 'adventure':
      return dest.type === 'Adventure' || dest.category === 'adventure' || tagText.includes('trek');
    case 'food-shopping':
      return dest.category === 'food-streets' || dest.category === 'shopping';
    case 'family':
      return dest.category === 'amusement-parks' || dest.familyFriendly === true;
    case 'hidden-gems':
      return dest.isHiddenGem || dest.category === 'hidden-gems' || tagText.includes('hidden gem');
    default:
      return tagText.includes(interest.toLowerCase());
  }
}

/**
 * Exact region query aliases so searching "north", "south india", "northeast", etc.
 * returns strictly that region instead of leaking across districts like "North Goa",
 * "South Delhi", "West Bengal", or substring "northeast".includes("north").
 */
const REGION_QUERY_MAP: Record<string, string> = {
  south: 'South India',
  'south india': 'South India',
  'southern india': 'South India',
  north: 'North India',
  'north india': 'North India',
  'northern india': 'North India',
  northeast: 'Northeast India',
  'north east': 'Northeast India',
  'north-east': 'Northeast India',
  'northeast india': 'Northeast India',
  'north east india': 'Northeast India',
  'north-east india': 'Northeast India',
  'seven sisters': 'Northeast India',
  east: 'East India',
  'east india': 'East India',
  'eastern india': 'East India',
  west: 'West India',
  'west india': 'West India',
  'western india': 'West India',
  central: 'Central India',
  'central india': 'Central India',
};

/**
 * Common alternate/former Indian city & state names mapped to catalog spellings.
 */
const SEARCH_QUERY_ALIASES: Record<string, string> = {
  bangalore: 'bengaluru',
  bombay: 'mumbai',
  madras: 'chennai',
  calcutta: 'kolkata',
  cochin: 'kochi',
  trivandrum: 'thiruvananthapuram',
  banaras: 'varanasi',
  benares: 'varanasi',
  kashi: 'varanasi',
  mysore: 'mysuru',
  pondicherry: 'puducherry',
  allahabad: 'prayagraj',
  orissa: 'odisha',
  uttaranchal: 'uttarakhand',
  poona: 'pune',
  gurgaon: 'gurugram',
  'port blair': 'sri vijaya puram',
  simla: 'shimla',
  alleppey: 'alappuzha',
  vizag: 'visakhapatnam',
  baroda: 'vadodara',
};

function normalizeQueryText(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function resolveRegionQuery(rawQuery: string): string | null {
  const normalized = normalizeQueryText(rawQuery);
  return REGION_QUERY_MAP[normalized] ?? null;
}

function expandQueryAliases(normalized: string): string[] {
  const variants = new Set<string>([normalized]);
  if (SEARCH_QUERY_ALIASES[normalized]) {
    variants.add(SEARCH_QUERY_ALIASES[normalized]);
  }
  const replaced = normalized
    .split(' ')
    .map((tok) => SEARCH_QUERY_ALIASES[tok] ?? tok)
    .join(' ');
  variants.add(replaced);
  return Array.from(variants);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWordPrefix(haystack: string, term: string): boolean {
  if (!term) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(term)}`);
  return re.test(haystack);
}

/**
 * Deterministic search relevance ranking used when a query string is active.
 * Returns 0 when the destination does not match the query.
 */
export function computeSearchRelevanceScore(dest: Destination, rawQuery: string): number {
  const normalized = normalizeQueryText(rawQuery);
  if (!normalized) return 1;

  // Strict region matching for region-only queries (avoids North Goa in North India,
  // South Delhi in South India, and Northeast India inside North/East India).
  const targetRegion = resolveRegionQuery(normalized);
  if (targetRegion) {
    return dest.region.toLowerCase() === targetRegion.toLowerCase() ? 100 : 0;
  }

  const name = dest.name.toLowerCase();
  const city = dest.city.toLowerCase();
  const district = (dest.district ?? '').toLowerCase();
  const state = dest.state.toLowerCase();
  const country = dest.country.toLowerCase();
  const region = dest.region.toLowerCase();
  const structuredMeta = [
    region,
    dest.category.replace(/-/g, ' '),
    dest.type,
    ...dest.tags,
    ...dest.attractions,
  ]
    .join(' ')
    .toLowerCase();
  const body = `${dest.shortDescription} ${dest.description}`.toLowerCase();
  const haystack = `${name} ${city} ${district} ${state} ${country} ${structuredMeta} ${body}`;

  let bestScore = 0;

  for (const query of expandQueryAliases(normalized)) {
    const tokens = query.split(/\s+/).filter(Boolean);
    const hasPhraseMatch = matchesWordPrefix(haystack, query);
    const allTokensMatch = tokens.every((t) => matchesWordPrefix(haystack, t));

    if (!hasPhraseMatch && !allTokensMatch) {
      continue;
    }

    let score = 0;
    if (name === query) score += 100;
    else if (name.startsWith(query)) score += 80;
    else if (matchesWordPrefix(name, query)) score += 65;
    else if (tokens.every((t) => matchesWordPrefix(name, t))) score += 55;

    if (city === query || district === query || state === query || country === query) score += 50;
    else if (city.startsWith(query) || district.startsWith(query) || state.startsWith(query)) score += 42;
    else if (
      matchesWordPrefix(city, query) ||
      matchesWordPrefix(district, query) ||
      matchesWordPrefix(state, query) ||
      matchesWordPrefix(country, query)
    ) {
      score += 35;
    }

    if (region === query) score += 45;
    else if (matchesWordPrefix(structuredMeta, query)) score += 28;
    else if (tokens.some((t) => matchesWordPrefix(structuredMeta, t))) score += 14;

    if (matchesWordPrefix(body, query)) score += 15;
    else if (allTokensMatch) score += 10;

    if (score > bestScore) {
      bestScore = score;
    }
  }

  return bestScore;
}

export function filterAndSortDestinations(
  destinations: Destination[],
  filters: Partial<DestinationFilters>,
  favouriteIds?: Set<string> | string[],
): Destination[] {
  const merged: DestinationFilters = { ...DEFAULT_FILTERS, ...filters };
  const query = merged.query.trim();
  const favSet = favouriteIds
    ? favouriteIds instanceof Set
      ? favouriteIds
      : new Set(favouriteIds)
    : null;

  const scored: Array<{ dest: Destination; score: number }> = [];

  for (const dest of destinations) {
    if (merged.country !== 'all' && dest.country.toLowerCase() !== merged.country.toLowerCase()) {
      continue;
    }
    if (merged.category !== 'all' && dest.category !== merged.category) {
      if (!(merged.category === 'hidden-gems' && dest.isHiddenGem)) {
        continue;
      }
    }
    if (merged.state !== 'all' && dest.state.toLowerCase() !== merged.state.toLowerCase()) {
      continue;
    }
    if (merged.city !== 'all' && dest.city.toLowerCase() !== merged.city.toLowerCase()) {
      continue;
    }
    if (merged.region !== 'all' && dest.region.toLowerCase() !== merged.region.toLowerCase()) {
      continue;
    }
    if (merged.type !== 'all' && dest.type !== merged.type) {
      continue;
    }
    if (!matchesSeasonFilter(dest.visitingInfo.bestSeason, merged.season)) {
      continue;
    }
    if (!matchesBudgetFilter(dest, merged.budget)) {
      continue;
    }
    if (!matchesInterestFilter(dest, merged.interest)) {
      continue;
    }
    if (merged.onlyHiddenGems && !dest.isHiddenGem) {
      continue;
    }
    if (merged.onlyTrending && !dest.isTrending) {
      continue;
    }
    if (merged.onlyFavourites && (!favSet || !favSet.has(dest.id))) {
      continue;
    }

    const score = query.length > 0 ? computeSearchRelevanceScore(dest, query) : 0;
    if (query.length > 0 && score === 0) {
      continue;
    }

    scored.push({ dest, score });
  }

  switch (merged.sortBy) {
    case 'relevance':
      if (query.length > 0) {
        scored.sort(
          (a, b) =>
            b.score - a.score ||
            b.dest.popularityScore - a.dest.popularityScore ||
            a.dest.name.localeCompare(b.dest.name),
        );
      } else {
        scored.sort(
          (a, b) =>
            b.dest.popularityScore - a.dest.popularityScore ||
            a.dest.name.localeCompare(b.dest.name),
        );
      }
      break;
    case 'name-asc':
      scored.sort((a, b) => a.dest.name.localeCompare(b.dest.name));
      break;
    case 'name-desc':
      scored.sort((a, b) => b.dest.name.localeCompare(a.dest.name));
      break;
    case 'state':
      scored.sort(
        (a, b) =>
          a.dest.state.localeCompare(b.dest.state) ||
          a.dest.name.localeCompare(b.dest.name),
      );
      break;
    case 'popular':
    default:
      scored.sort(
        (a, b) =>
          b.dest.popularityScore - a.dest.popularityScore ||
          a.dest.name.localeCompare(b.dest.name),
      );
      break;
  }

  return scored.map((item) => item.dest);
}

export function extractUniqueCountries(destinations: Destination[]): string[] {
  return Array.from(new Set(destinations.map((d) => d.country))).sort((a, b) => a.localeCompare(b));
}

export function extractUniqueStates(destinations: Destination[], countryFilter = 'all'): string[] {
  const pool =
    countryFilter === 'all'
      ? destinations
      : destinations.filter((d) => d.country.toLowerCase() === countryFilter.toLowerCase());
  return Array.from(new Set(pool.map((d) => d.state))).sort((a, b) => a.localeCompare(b));
}

export function extractUniqueCities(destinations: Destination[], stateFilter = 'all'): string[] {
  const pool =
    stateFilter === 'all'
      ? destinations
      : destinations.filter((d) => d.state.toLowerCase() === stateFilter.toLowerCase());
  return Array.from(new Set(pool.map((d) => d.city))).sort((a, b) => a.localeCompare(b));
}

export function extractUniqueRegions(destinations: Destination[]): string[] {
  return Array.from(new Set(destinations.map((d) => d.region))).sort((a, b) => a.localeCompare(b));
}

export function extractTaggedBudgetTiers(destinations: Destination[]): BudgetLevel[] {
  const set = new Set<BudgetLevel>();
  for (const d of destinations) {
    if (d.budgetTier) set.add(d.budgetTier);
  }
  const order: BudgetLevel[] = ['Budget', 'Moderate', 'Comfort', 'Luxury'];
  return order.filter((tier) => set.has(tier));
}

export function extractCategoryCounts(
  destinations: Destination[],
): Record<DestinationCategoryId | 'all', number> {
  const counts: Record<string, number> = { all: destinations.length };
  for (const d of destinations) {
    counts[d.category] = (counts[d.category] ?? 0) + 1;
    if (d.isHiddenGem && d.category !== 'hidden-gems') {
      counts['hidden-gems'] = (counts['hidden-gems'] ?? 0) + 1;
    }
  }
  return counts as Record<DestinationCategoryId | 'all', number>;
}

export function countActiveFilters(filters: DestinationFilters): number {
  let count = 0;
  if (filters.query.trim() !== '') count += 1;
  if (filters.country !== 'all') count += 1;
  if (filters.category !== 'all') count += 1;
  if (filters.region !== 'all') count += 1;
  if (filters.state !== 'all') count += 1;
  if (filters.city !== 'all') count += 1;
  if (filters.type !== 'all') count += 1;
  if (filters.season !== 'all') count += 1;
  if (filters.budget !== 'all') count += 1;
  if (filters.interest !== 'all') count += 1;
  if (filters.onlyHiddenGems) count += 1;
  if (filters.onlyTrending) count += 1;
  if (filters.onlyFavourites) count += 1;
  return count;
}
