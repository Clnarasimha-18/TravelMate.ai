import type { Destination, GeneratedItinerary } from '../../types/domain';

const DEFAULT_MAX_CONTEXT_CHARS = 1400;

/**
 * Selects the most relevant destinations from the catalog for a user's prompt
 * and formats a concise summary strictly capped within maxChars so backend
 * validation limits are never exceeded as the catalog grows.
 */
export function buildRelevantCatalogContext(
  destinations: Destination[],
  query: string,
  maxChars = DEFAULT_MAX_CONTEXT_CHARS,
): string {
  const normalizedQuery = query.trim().toLowerCase();
  const tokens = normalizedQuery
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !STOP_WORDS.has(t));

  const ranked = destinations
    .map((dest) => {
      let score = 0;
      const name = dest.name.toLowerCase();
      const city = dest.city.toLowerCase();
      const district = (dest.district ?? '').toLowerCase();
      const state = dest.state.toLowerCase();
      const category = dest.category.replace(/-/g, ' ').toLowerCase();
      const tags = dest.tags.join(' ').toLowerCase();
      const type = dest.type.toLowerCase();

      if (normalizedQuery) {
        if (normalizedQuery.includes(name)) score += 100;
        if (normalizedQuery.includes(state)) score += 45;
        if (normalizedQuery.includes(city)) score += 40;
        if (district && normalizedQuery.includes(district)) score += 35;

        for (const token of tokens) {
          if (name.includes(token)) score += 28;
          if (state.includes(token)) score += 18;
          if (city.includes(token)) score += 16;
          if (category.includes(token) || type.includes(token)) score += 14;
          if (tags.includes(token)) score += 10;
        }
      }

      if (dest.isFeatured) score += 2;
      if (dest.isTrending) score += 1;

      return { dest, score };
    })
    .sort(
      (a, b) =>
        b.score - a.score ||
        b.dest.popularityScore - a.dest.popularityScore ||
        a.dest.name.localeCompare(b.dest.name),
    );

  const lines: string[] = [];
  let length = 0;

  for (const { dest } of ranked) {
    const entry = `${dest.name} (${dest.city}, ${dest.state} · ${dest.visitingInfo.bestSeason})`;
    const sep = lines.length === 0 ? 0 : 2;
    if (length + sep + entry.length > maxChars) {
      if (lines.length >= 6) break;
      continue;
    }
    lines.push(entry);
    length += sep + entry.length;
    if (lines.length >= 22) break;
  }

  return lines.join('; ');
}

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'near',
  'from',
  'that',
  'this',
  'what',
  'show',
  'plan',
  'trip',
  'days',
  'day',
  'best',
  'good',
  'places',
  'place',
  'suggest',
  'create',
  'about',
  'around',
  'india',
  'travel',
  'visit',
  'want',
  'need',
  'family',
  'budget',
  'friendly',
]);

/**
 * Finds real catalog destinations referenced by exact name inside AI reply text
 * so the UI can show safe React Router links without rendering raw HTML.
 */
export function findMentionedDestinations(
  text: string,
  destinations: Destination[],
  limit = 6,
): Destination[] {
  if (!text.trim()) return [];
  const lower = text.toLowerCase();
  const matches: Array<{ dest: Destination; position: number; length: number }> = [];
  const seen = new Set<string>();

  const sortedByLength = [...destinations].sort((a, b) => b.name.length - a.name.length);
  for (const dest of sortedByLength) {
    if (seen.has(dest.id)) continue;
    const candidate = dest.name.trim().toLowerCase();
    if (candidate.length < 4) continue;
    const idx = lower.indexOf(candidate);
    if (idx === -1) continue;

    // Ensure basic word boundary so short names don't match mid-word
    const before = idx > 0 ? lower[idx - 1] : ' ';
    const after = idx + candidate.length < lower.length ? lower[idx + candidate.length] : ' ';
    if (/[a-z0-9]/i.test(before) || /[a-z0-9]/i.test(after)) continue;

    seen.add(dest.id);
    matches.push({ dest, position: idx, length: candidate.length });
  }

  return matches
    .sort((a, b) => a.position - b.position || b.length - a.length)
    .slice(0, limit)
    .map((m) => m.dest);
}

/**
 * Extracts matching catalog destination IDs from a generated itinerary
 * for saving trips and launching the Multi-Stop Journey Planner.
 */
export function matchItineraryDestinationIds(
  itinerary: GeneratedItinerary,
  destinations: Destination[],
  limit = 6,
): string[] {
  const combinedText = [
    itinerary.destinationName,
    itinerary.title,
    ...itinerary.days.flatMap((d) => d.items.map((item) => item.place)),
  ].join(' | ');

  return findMentionedDestinations(combinedText, destinations, limit).map((d) => d.id);
}

/**
 * Builds clean plain-text export of a generated itinerary for clipboard copy.
 */
export function formatItineraryPlainText(itinerary: GeneratedItinerary): string {
  const lines: string[] = [
    itinerary.title,
    `${itinerary.startingLocation} -> ${itinerary.destinationName} | ${itinerary.daysCount} day(s) | ${itinerary.travellers} traveller(s) | ${itinerary.budgetLevel}`,
    `Budget guidance: ${itinerary.estimatedBudgetSummary}`,
    '',
  ];

  for (const day of itinerary.days) {
    lines.push(`Day ${day.day}: ${day.title}`);
    if (day.summary) lines.push(day.summary);
    for (const item of day.items) {
      lines.push(
        `- [${item.timeOfDay}] ${item.place} (${item.duration}, ${item.estimatedCostNote}): ${item.activity} | Tip: ${item.tip}`,
      );
    }
    lines.push('');
  }

  if (itinerary.nearbySuggestions.length > 0) {
    lines.push('Nearby additions:');
    for (const s of itinerary.nearbySuggestions) lines.push(`- ${s}`);
    lines.push('');
  }

  if (itinerary.alternatives.length > 0) {
    lines.push('Alternative destinations:');
    for (const a of itinerary.alternatives) lines.push(`- ${a}`);
    lines.push('');
  }

  if (itinerary.travelNotes && itinerary.travelNotes.length > 0) {
    lines.push('Travel & verification notes:');
    for (const note of itinerary.travelNotes) lines.push(`- ${note}`);
    lines.push('');
  }

  lines.push('Note: Verify current opening hours, permits, and ticket fees on official tourism portals.');
  return lines.join('\n').trim();
}

/**
 * Builds a concise catalog fact string for grounding /api/ai/itinerary when
 * the requested destination matches a curated catalog record.
 */
export function buildDestinationGroundingNote(
  destinationName: string,
  destinations: Destination[],
): string {
  const lower = destinationName.trim().toLowerCase();
  if (!lower) return '';
  const match = destinations.find(
    (d) =>
      d.name.toLowerCase() === lower ||
      d.city.toLowerCase() === lower ||
      d.name.toLowerCase().includes(lower) ||
      lower.includes(d.name.toLowerCase()),
  );
  if (!match) return '';
  return [
    `Catalog match: ${match.name} (${match.city}, ${match.state}, ${match.region})`,
    `Best season: ${match.visitingInfo.bestSeason}`,
    `Ideal duration: ${match.visitingInfo.idealDuration}`,
    `Hours note: ${match.visitingInfo.openingNote}`,
    `Entry fee note: ${match.visitingInfo.entryFeeNote}`,
    match.attractions.length > 0 ? `Key attractions: ${match.attractions.slice(0, 6).join(', ')}` : '',
  ]
    .filter(Boolean)
    .join(' | ');
}
