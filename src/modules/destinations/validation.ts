import { z } from 'zod';

const safeUrlSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith('/') || val.startsWith('blob:')) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:';
      } catch {
        return false;
      }
    },
    { message: 'URL must start with https://, http://, or /' },
  );

export const destinationFormSchema = z.object({
  name: z.string().trim().min(2, 'Destination name must be at least 2 characters.').max(120),
  state: z.string().trim().min(2, 'State is required.').max(80),
  district: z.string().trim().max(80).optional().default(''),
  city: z.string().trim().min(2, 'City or district is required.').max(80),
  sourceName: z.string().trim().max(120).optional().default(''),
  region: z.enum([
    'South India',
    'North India',
    'West India',
    'East India',
    'Central India',
    'Northeast India',
  ]),
  category: z.enum([
    'temples-spiritual',
    'beaches-islands',
    'historical-monuments',
    'forts-palaces',
    'waterfalls',
    'hill-stations',
    'mountains-valleys',
    'forests-parks',
    'adventure',
    'museums',
    'attractions',
    'wildlife',
    'lakes-rivers',
    'shopping',
    'food-streets',
    'amusement-parks',
    'hidden-gems',
  ]),
  type: z.enum(['Heritage', 'Spiritual', 'Nature', 'Coastal', 'Urban', 'Adventure', 'Leisure']),
  shortDescription: z.string().trim().min(12, 'Add a concise summary (at least 12 characters).').max(220),
  description: z.string().trim().min(25, 'Add a fuller description (at least 25 characters).').max(2000),
  latitude: z.coerce.number().min(6, 'Latitude must be between 6 and 38 for India.').max(38),
  longitude: z.coerce.number().min(68, 'Longitude must be between 68 and 98 for India.').max(98),
  bestSeason: z.string().trim().min(3, 'Best visiting season is required.').max(80),
  idealDuration: z.string().trim().min(2, 'Ideal duration is required.').max(60),
  openingNote: z.string().trim().min(5, 'Include visiting hours guidance.').max(300),
  entryFeeNote: z.string().trim().min(5, 'Include entry fee guidance.').max(300),
  officialSourceLabel: z.string().trim().min(2, 'Source label is required.').max(120),
  imageUrl: safeUrlSchema.optional().or(z.literal('')),
  tour360Url: safeUrlSchema.optional().or(z.literal('')),
  isFeatured: z.boolean().default(false),
  isTrending: z.boolean().default(false),
  isHiddenGem: z.boolean().default(false),
  attractionsText: z.string().optional().default(''),
  tagsText: z.string().optional().default(''),
});

export function getLocalTodayIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLocalCurrentMonthIso(now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function isTodayOrFutureTravelValue(raw: string, now: Date = new Date()): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (/^\d{4}-\d{2}$/.test(trimmed)) {
    return trimmed >= getLocalCurrentMonthIso(now);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed >= getLocalTodayIso(now);
  }
  return true;
}

export const plannerFormSchema = z.object({
  startingLocation: z.string().trim().min(2, 'Enter a starting city or location.').max(80),
  destination: z.string().trim().min(2, 'Enter a destination or region.').max(100),
  days: z.coerce.number().int().min(1, 'Trip must be at least 1 day.').max(14, 'Maximum 14 days per generated plan.'),
  travellers: z.coerce.number().int().min(1, 'At least 1 traveller required.').max(20, 'Maximum 20 travellers.'),
  budgetLevel: z.enum(['Budget', 'Moderate', 'Comfort', 'Luxury']),
  travelDate: z
    .string()
    .trim()
    .optional()
    .default('')
    .refine((val) => isTodayOrFutureTravelValue(val), {
      message: 'Please select today or a future date/month.',
    }),
  preferences: z.string().trim().max(400).optional().default(''),
  interests: z.array(z.string()).min(1, 'Select at least one interest.'),
});

export type DestinationFormInput = z.infer<typeof destinationFormSchema>;
export type PlannerFormInput = z.infer<typeof plannerFormSchema>;

export function extractFieldErrors(error: z.ZodError): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!map[key]) {
      map[key] = issue.message;
    }
  }
  return map;
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') || url.startsWith('blob:')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
