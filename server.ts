import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import { describeWmoCode } from './src/modules/weather/weatherLogic.ts';
import { formatWhatsAppSuggestionMessage } from './src/modules/suggestions/placeSuggestionsLogic.ts';
import {
  buildAdminAllowlist,
  evaluateAdminClaims,
  type AdminAuthDecision,
  type FirebaseTokenPayload,
} from './src/modules/admin/adminAuthLogic.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const itineraryRequestSchema = z.object({
  startingLocation: z.string().trim().min(2).max(80),
  destination: z.string().trim().min(2).max(100),
  days: z.coerce.number().int().min(1).max(14),
  travellers: z.coerce.number().int().min(1).max(20),
  budgetLevel: z.enum(['Budget', 'Moderate', 'Comfort', 'Luxury']),
  travelDate: z.string().trim().max(40).optional().default(''),
  preferences: z.string().trim().max(400).optional().default(''),
  interests: z.array(z.string().trim().max(60)).min(1).max(10),
  groundingNote: z.string().trim().max(800).optional().default(''),
  language: z.string().trim().max(80).optional().default('English'),
});

const modifyRequestSchema = z.object({
  currentItinerary: z.record(z.string(), z.unknown()),
  instruction: z.string().trim().min(3).max(500),
  language: z.string().trim().max(80).optional().default('English'),
});

const chatRequestSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(2000),
      }),
    )
    .min(1)
    .max(20),
  destinationContext: z.string().trim().max(2000).optional().default(''),
  language: z.string().trim().max(80).optional().default('English'),
});

const suggestionRequestSchema = z.object({
  name: z.string().trim().min(2).max(120),
  state: z.string().trim().min(2).max(80),
  city: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(80),
  language: z.string().trim().max(80).optional().default('English'),
});

function buildLanguageDirective(language?: string): string {
  const clean = (language ?? '').trim();
  if (!clean || clean.toLowerCase() === 'english') return '';
  return ` Respond naturally and fluently in ${clean}. Keep proper Indian destination names recognizable (include the English name in parentheses when helpful for catalog links).`;
}

const itineraryJsonSchema = {
  type: 'object',
  properties: {
    title: { type: 'string' },
    estimatedBudgetSummary: { type: 'string' },
    days: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          day: { type: 'integer' },
          title: { type: 'string' },
          summary: { type: 'string' },
          items: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                timeOfDay: { type: 'string' },
                place: { type: 'string' },
                activity: { type: 'string' },
                duration: { type: 'string' },
                estimatedCostNote: { type: 'string' },
                tip: { type: 'string' },
              },
              required: ['timeOfDay', 'place', 'activity', 'duration', 'estimatedCostNote', 'tip'],
            },
          },
        },
        required: ['day', 'title', 'summary', 'items'],
      },
    },
    nearbySuggestions: { type: 'array', items: { type: 'string' } },
    alternatives: { type: 'array', items: { type: 'string' } },
    travelNotes: { type: 'array', items: { type: 'string' } },
  },
  required: [
    'title',
    'estimatedBudgetSummary',
    'days',
    'nearbySuggestions',
    'alternatives',
    'travelNotes',
  ],
};

function isQuotaOrRateLimitError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('Rate limit');
}

function stripJsonCodeFence(raw: string): string {
  return raw.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
}

interface NonStreamInteractionParams {
  input: string | Array<{ role: string; content: string }>;
  system_instruction?: string;
  generation_config?: {
    thinking_level?: 'minimal' | 'low' | 'medium' | 'high';
    [key: string]: unknown;
  };
  response_format?: {
    type: string;
    mime_type?: string;
    schema?: Record<string, unknown>;
  };
  store?: boolean;
}

type NonStreamInteractionResult = Extract<
  Awaited<ReturnType<GoogleGenAI['interactions']['create']>>,
  { id: string }
>;

async function createInteractionWithFallback(
  ai: GoogleGenAI,
  primaryModel: string,
  fallbackModel: string,
  params: NonStreamInteractionParams,
): Promise<NonStreamInteractionResult> {
  const buildParams = (model: string) =>
    ({
      ...params,
      model,
      stream: false,
      ...(model === 'gemini-3.5-flash-lite' || model === 'gemini-helium'
        ? { generation_config: params.generation_config ?? { thinking_level: 'minimal' } }
        : {}),
    }) as Parameters<GoogleGenAI['interactions']['create']>[0];

  try {
    return (await ai.interactions.create(buildParams(primaryModel))) as NonStreamInteractionResult;
  } catch (err) {
    if (isQuotaOrRateLimitError(err) && primaryModel !== fallbackModel) {
      console.warn(`[ai] ${primaryModel} rate-limited, falling back to ${fallbackModel}`);
      return (await ai.interactions.create(buildParams(fallbackModel))) as NonStreamInteractionResult;
    }
    throw err;
  }
}

function handleGeminiError(res: Response, err: unknown) {
  const message = err instanceof Error ? err.message : 'Unexpected AI service error.';
  const status =
    message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
      ? 429
      : message.includes('401') || message.includes('403') || message.includes('API_KEY')
        ? 401
        : 502;
  return res.status(status).json({
    error:
      status === 429
        ? 'AI quota limit reached. Please wait a moment or check your billing plan in Settings > Secrets.'
        : status === 401
          ? 'Please verify GEMINI_API_KEY in the Settings > Secrets panel.'
          : 'Unable to reach the TravelMate AI service right now. Please try again.',
    detail: message,
  });
}

export function createApiApp() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const aiConfigured = Boolean(getGeminiClient());
    res.json({ status: 'ok', aiConfigured });
  });

  const translateRequestSchema = z.object({
    targetCode: z.string().trim().min(2).max(12),
    targetLanguage: z.string().trim().min(2).max(80),
    texts: z.array(z.string().max(800)).min(1).max(60),
  });

  const translateResponseSchema = {
    type: 'object',
    properties: {
      translations: {
        type: 'array',
        items: { type: 'string' },
      },
    },
    required: ['translations'],
  };

  const translationCache = new Map<string, { value: string; expiresAt: number }>();
  const TRANSLATION_CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7;

  app.post('/api/translate', async (req: Request, res: Response) => {
    const parsed = translateRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid translation request payload.' });
    }

    const targetCode = parsed.data.targetCode.toLowerCase();
    const targetLanguage = parsed.data.targetLanguage;
    const uniqueTexts = Array.from(
      new Set(
        parsed.data.texts
          .map((item) => item.replace(/\s+/g, ' ').trim())
          .filter((item) => item.length > 0 && item.length <= 800),
      ),
    );

    const translations: Record<string, string> = {};
    if (targetCode === 'en' || uniqueTexts.length === 0) {
      for (const text of uniqueTexts) translations[text] = text;
      return res.json({ translations, fallback: false });
    }

    const now = Date.now();
    const uncached: string[] = [];
    for (const text of uniqueTexts) {
      const cacheKey = `${targetCode}|${text}`;
      const hit = translationCache.get(cacheKey);
      if (hit && hit.expiresAt > now) {
        translations[text] = hit.value;
      } else {
        uncached.push(text);
      }
    }

    if (uncached.length === 0) {
      return res.json({ translations, fallback: false });
    }

    const ai = getGeminiClient();
    if (!ai) {
      for (const text of uncached) translations[text] = text;
      return res.json({ translations, fallback: true });
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const prompt = [
        `Translate each string in the JSON array below from English into ${targetLanguage} (${targetCode}).`,
        'Rules:',
        '- Return a JSON object with a single "translations" array of the exact same length and order as the input.',
        '- Translate naturally, concisely, and accurately for a travel discovery app.',
        '- Preserve numbers, punctuation, placeholder tokens like "{count}", "{place}", "{days}", "{label}", "{brand}", symbols like "·" or "–", and proper brand names like "TravelMate AI" or "Google Maps".',
        '- Use strictly the authentic Unicode script of the target language only. Never mix characters from neighboring scripts (for example, never put Kannada glyphs in Telugu text or vice versa).',
        '- Transliterate Indian city, state, and landmark names naturally into the target script when appropriate so cards read smoothly in that language.',
        '- Do not add extra commentary, facts, or parentheses unless already present in the input.',
        `Input JSON array (${uncached.length} items):`,
        JSON.stringify(uncached),
      ].join('\n');

      const interactionPromise = createInteractionWithFallback(
        ai,
        'gemini-3.5-flash-lite',
        'gemini-helium',
        {
          input: prompt,
          system_instruction: `You are a precise multilingual UI and travel copy translator. Output ONLY valid JSON matching the schema with translations in ${targetLanguage}.`,
          generation_config: { thinking_level: 'minimal' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: translateResponseSchema,
          },
          store: false,
        },
      );

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => reject(new Error('Translation timeout')), 25000);
      });

      const interaction = await Promise.race([interactionPromise, timeoutPromise]);
      const raw = interaction.output_text?.trim();
      if (!raw) {
        console.warn(`[translate] empty output for ${targetCode} (${uncached.length} items)`);
        for (const text of uncached) translations[text] = text;
        return res.json({ translations, fallback: true });
      }

      const cleaned = stripJsonCodeFence(raw);
      const data = JSON.parse(cleaned) as { translations?: unknown };
      const list = Array.isArray(data.translations) ? data.translations : [];
      if (list.length !== uncached.length) {
        console.warn(`[translate] length mismatch for ${targetCode}: got ${list.length}, expected ${uncached.length}`);
        for (let i = 0; i < uncached.length; i += 1) {
          const original = uncached[i];
          const translated = typeof list[i] === 'string' ? list[i].trim() : '';
          translations[original] = translated || original;
        }
        return res.json({ translations, fallback: true });
      }

      for (let i = 0; i < uncached.length; i += 1) {
        const original = uncached[i];
        const candidate = typeof list[i] === 'string' ? list[i].trim() : '';
        const value = candidate || original;
        translations[original] = value;
        translationCache.set(`${targetCode}|${original}`, {
          value,
          expiresAt: Date.now() + TRANSLATION_CACHE_TTL_MS,
        });
      }

      while (translationCache.size > 8000) {
        const oldestKey = translationCache.keys().next().value;
        if (!oldestKey) break;
        translationCache.delete(oldestKey);
      }

      return res.json({ translations, fallback: false });
    } catch (err) {
      console.warn(
        `[translate] fallback for ${targetCode} (${uncached.length} items):`,
        err instanceof Error ? err.message : err,
      );
      for (const text of uncached) {
        if (!translations[text]) translations[text] = text;
      }
      return res.json({ translations, fallback: true });
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  });

  const photoCache = new Map<string, { imageUrl: string | null; attribution: string | null; expiresAt: number }>();
  const PHOTO_CACHE_TTL_MS = 1000 * 60 * 60 * 12;

  const destinationPhotoQuerySchema = z.object({
    name: z.string().trim().min(2).max(140),
    city: z.string().trim().max(100).optional().default(''),
    state: z.string().trim().max(100).optional().default(''),
  });

  function isValidWikimediaPhotoUrl(raw?: string): boolean {
    if (!raw) return false;
    try {
      const u = new URL(raw);
      if (u.protocol !== 'https:') return false;
      const host = u.hostname.toLowerCase();
      if (host !== 'upload.wikimedia.org' && host !== 'thumb.wikimedia.org') return false;
      const pathLower = u.pathname.toLowerCase();
      if (
        pathLower.endsWith('.svg') ||
        pathLower.endsWith('.gif') ||
        pathLower.endsWith('.tif') ||
        pathLower.endsWith('.tiff') ||
        pathLower.endsWith('.pdf') ||
        pathLower.includes('map_') ||
        pathLower.includes('_map') ||
        pathLower.includes('locator') ||
        pathLower.includes('location_map') ||
        pathLower.includes('flag_of_') ||
        pathLower.includes('emblem_of_') ||
        pathLower.includes('coat_of_arms') ||
        pathLower.includes('logo')
      ) {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function toHdThumbUrl(url: string, targetWidth = 1400): string {
    // Keep Wikimedia thumbnails crisp (~1280-1600px) without pulling massive 8K originals
    if (url.includes('/thumb/') && /\/\d+px-/.test(url)) {
      return url.replace(/\/\d+px-/, `/${targetWidth}px-`);
    }
    return url;
  }

  async function fetchWikipediaSummaryPhoto(title: string): Promise<{ imageUrl: string; attribution: string } | null> {
    const cleanTitle = title.trim().replace(/\s+/g, '_');
    if (!cleanTitle) return null;
    const endpoint = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanTitle)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(endpoint, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'TravelMateAI/1.0 (https://travelmate-ai.example; destination-gallery)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        type?: string;
        title?: string;
        thumbnail?: { source?: string; width?: number; height?: number };
        originalimage?: { source?: string; width?: number; height?: number };
      };
      if (data.type === 'disambiguation') return null;

      const orig = data.originalimage;
      const thumb = data.thumbnail;
      const candidate =
        orig?.source && isValidWikimediaPhotoUrl(orig.source) && (orig.width ?? 0) >= 640
          ? orig.source
          : thumb?.source && isValidWikimediaPhotoUrl(thumb.source) && (thumb.width ?? 0) >= 320
            ? thumb.source
            : null;
      if (!candidate) return null;

      // Prefer a sharp 1400px thumb if available, or originalimage if already modest
      let finalUrl = candidate;
      if (thumb?.source && isValidWikimediaPhotoUrl(thumb.source) && thumb.source.includes('/thumb/')) {
        finalUrl = toHdThumbUrl(thumb.source, 1280);
      } else if (orig?.source && isValidWikimediaPhotoUrl(orig.source)) {
        finalUrl = toHdThumbUrl(orig.source, 1400);
      }
      return {
        imageUrl: finalUrl,
        attribution: data.title ? `Wikimedia Commons · ${data.title}` : 'Wikimedia Commons',
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function searchWikipediaBestTitle(query: string): Promise<string | null> {
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=3&format=json`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'TravelMateAI/1.0 (https://travelmate-ai.example; destination-gallery)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        query?: { search?: Array<{ title?: string }> };
      };
      const results = data.query?.search ?? [];
      return results.find((r) => Boolean(r.title))?.title ?? null;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function fetchWikimediaCommonsPhoto(query: string): Promise<{ imageUrl: string; attribution: string } | null> {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=5&gsrsearch=${encodeURIComponent(query)}&prop=imageinfo&iiprop=url|size|mime&iiurlwidth=1280&format=json`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'TravelMateAI/1.0 (https://travelmate-ai.example; destination-gallery)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        query?: {
          pages?: Record<
            string,
            {
              title?: string;
              imageinfo?: Array<{
                url?: string;
                thumburl?: string;
                width?: number;
                height?: number;
                mime?: string;
              }>;
            }
          >;
        };
      };
      const pages = Object.values(data.query?.pages ?? {});
      for (const p of pages) {
        const info = p.imageinfo?.[0];
        if (!info || !info.mime?.startsWith('image/jpeg')) continue;
        if ((info.width ?? 0) < 500) continue;
        const chosen = info.thumburl || info.url;
        if (!chosen || !isValidWikimediaPhotoUrl(chosen)) continue;
        return {
          imageUrl: chosen,
          attribution: p.title ? `Wikimedia Commons · ${p.title.replace(/^File:/i, '').replace(/\.[^.]+$/, '')}` : 'Wikimedia Commons',
        };
      }
      return null;
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function fetchWikipediaSummaryFull(title: string): Promise<{
    title: string;
    extract: string;
    sourceUrl: string | null;
    imageUrl: string | null;
    attribution: string | null;
  } | null> {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const resp = await fetch(url, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'TravelMateAI/1.0 (https://travelmate-ai.example; place-info)',
          Accept: 'application/json',
        },
      });
      if (!resp.ok) return null;
      const data = (await resp.json()) as {
        type?: string;
        title?: string;
        extract?: string;
        content_urls?: { desktop?: { page?: string } };
        thumbnail?: { source?: string; width?: number };
        originalimage?: { source?: string; width?: number };
      };
      if (data.type === 'disambiguation') return null;

      let imageUrl: string | null = null;
      const orig = data.originalimage;
      const thumb = data.thumbnail;
      if (thumb?.source && isValidWikimediaPhotoUrl(thumb.source) && thumb.source.includes('/thumb/')) {
        imageUrl = toHdThumbUrl(thumb.source, 1280);
      } else if (orig?.source && isValidWikimediaPhotoUrl(orig.source) && (orig.width ?? 0) >= 500) {
        imageUrl = toHdThumbUrl(orig.source, 1400);
      } else if (thumb?.source && isValidWikimediaPhotoUrl(thumb.source) && (thumb.width ?? 0) >= 300) {
        imageUrl = thumb.source;
      }

      return {
        title: data.title || title,
        extract: (data.extract || '').trim(),
        sourceUrl: data.content_urls?.desktop?.page ?? null,
        imageUrl,
        attribution: imageUrl ? `Wikimedia Commons · ${data.title || title}` : null,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }

  app.get('/api/destination-photo', async (req: Request, res: Response) => {
    const parsed = destinationPhotoQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ imageUrl: null, attribution: null, source: 'invalid' });
    }
    const { name, city, state } = parsed.data;
    const cacheKey = `${name.toLowerCase()}|${city.toLowerCase()}|${state.toLowerCase()}`;
    const cached = photoCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.json({
        imageUrl: cached.imageUrl,
        attribution: cached.attribution,
        source: cached.imageUrl ? 'wikimedia' : 'none',
      });
    }

    const strippedName = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    // Handle combined names like "EsselWorld Bird Park / Marine Drive"
    const splitParts = strippedName
      .split(/\s*[\/|&]\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    const orderedParts = [...splitParts].reverse(); // Prefer the more specific landmark after "/"
    const directCandidates = Array.from(
      new Set(
        [
          name,
          strippedName,
          ...orderedParts.flatMap((p) => (city ? [`${p}, ${city}`, p] : [p])),
          city ? `${strippedName}, ${city}` : '',
          state ? `${strippedName}, ${state}` : '',
        ].filter(Boolean),
      ),
    );

    let hit: { imageUrl: string; attribution: string } | null = null;
    for (const candidate of directCandidates.slice(0, 5)) {
      hit = await fetchWikipediaSummaryPhoto(candidate);
      if (hit) break;
    }

    if (!hit) {
      for (const part of [strippedName, ...orderedParts].slice(0, 3)) {
        const searchTitle = await searchWikipediaBestTitle(
          [part, city || state].filter(Boolean).join(' '),
        );
        if (searchTitle) {
          hit = await fetchWikipediaSummaryPhoto(searchTitle);
          if (hit) break;
        }
      }
    }

    // Fallback to Wikimedia Commons direct JPEG search (great for key attractions & smaller landmarks)
    if (!hit) {
      for (const part of [strippedName, ...orderedParts].slice(0, 3)) {
        hit = await fetchWikimediaCommonsPhoto(part);
        if (!hit && city) {
          hit = await fetchWikimediaCommonsPhoto(`${part} ${city}`);
        }
        if (hit) break;
      }
    }

    photoCache.set(cacheKey, {
      imageUrl: hit?.imageUrl ?? null,
      attribution: hit?.attribution ?? null,
      expiresAt: Date.now() + (hit ? PHOTO_CACHE_TTL_MS : 1000 * 60 * 30),
    });

    // Keep cache bounded
    if (photoCache.size > 1500) {
      const oldestKey = photoCache.keys().next().value;
      if (oldestKey) photoCache.delete(oldestKey);
    }

    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.json({
      imageUrl: hit?.imageUrl ?? null,
      attribution: hit?.attribution ?? null,
      source: hit ? 'wikimedia' : 'none',
    });
  });

  // Free place details + HD photo aggregator (Wikipedia + Wikimedia Commons, no API key required)
  const placeInfoCache = new Map<
    string,
    {
      expiresAt: number;
      payload: {
        title: string | null;
        shortDescription: string | null;
        description: string | null;
        imageUrl: string | null;
        attribution: string | null;
        sourceUrl: string | null;
      };
    }
  >();

  app.get('/api/place-info', async (req: Request, res: Response) => {
    const parsed = destinationPhotoQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Place name is required.' });
    }
    const { name, city, state } = parsed.data;
    const cacheKey = `${name.toLowerCase()}|${city.toLowerCase()}|${state.toLowerCase()}`;
    const hitCache = placeInfoCache.get(cacheKey);
    if (hitCache && hitCache.expiresAt > Date.now()) {
      return res.json(hitCache.payload);
    }

    const stripped = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    const splitParts = stripped
      .split(/\s*[\/|&]\s*/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 3);
    const orderedParts = Array.from(new Set([...[...splitParts].reverse(), stripped]));

    let wiki: Awaited<ReturnType<typeof fetchWikipediaSummaryFull>> = null;
    for (const part of orderedParts.slice(0, 3)) {
      wiki = await fetchWikipediaSummaryFull(part);
      if (!wiki && city) {
        wiki = await fetchWikipediaSummaryFull(`${part}, ${city}`);
      }
      if (wiki) break;
    }
    if (!wiki) {
      for (const part of orderedParts.slice(0, 2)) {
        const bestTitle = await searchWikipediaBestTitle([part, city || state].filter(Boolean).join(' '));
        if (bestTitle) {
          wiki = await fetchWikipediaSummaryFull(bestTitle);
          if (wiki) break;
        }
      }
    }

    let imageUrl = wiki?.imageUrl ?? null;
    let attribution = wiki?.attribution ?? null;
    if (!imageUrl) {
      for (const part of orderedParts.slice(0, 3)) {
        const commons =
          (await fetchWikimediaCommonsPhoto(part)) ??
          (city ? await fetchWikimediaCommonsPhoto(`${part} ${city}`) : null);
        if (commons) {
          imageUrl = commons.imageUrl;
          attribution = commons.attribution;
          break;
        }
      }
    }

    const rawExtract = wiki?.extract ?? '';
    const firstSentence = rawExtract.split(/(?<=[.!?])\s+/)[0]?.trim() || rawExtract;
    const payload = {
      title: wiki?.title ?? null,
      shortDescription: firstSentence ? firstSentence.slice(0, 260) : null,
      description: rawExtract ? rawExtract.slice(0, 1100) : null,
      imageUrl,
      attribution,
      sourceUrl: wiki?.sourceUrl ?? null,
    };

    placeInfoCache.set(cacheKey, {
      expiresAt: Date.now() + (imageUrl || rawExtract ? PHOTO_CACHE_TTL_MS : 1000 * 60 * 30),
      payload,
    });
    if (placeInfoCache.size > 1000) {
      const oldest = placeInfoCache.keys().next().value;
      if (oldest) placeInfoCache.delete(oldest);
    }
    return res.json(payload);
  });

  app.post('/api/ai/itinerary', async (req: Request, res: Response) => {
    const parsed = itineraryRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please complete all required trip details.', issues: parsed.error.issues });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API is not configured. Add GEMINI_API_KEY in Settings > Secrets to generate live itineraries.',
      });
    }

    const data = parsed.data;
    const prompt = [
      `Plan a practical ${data.days}-day itinerary for ${data.travellers} traveller(s).`,
      `Starting location: ${data.startingLocation}`,
      `Primary destination: ${data.destination}`,
      `Budget level: ${data.budgetLevel}`,
      data.travelDate ? `Preferred travel date/season: ${data.travelDate}` : '',
      `Interests: ${data.interests.join(', ')}`,
      data.preferences ? `Preferences: ${data.preferences}` : '',
      data.groundingNote ? `Verified TravelMate AI catalog facts:\n${data.groundingNote}` : '',
      'Be truthful: give approximate budget ranges rather than claiming exact live ticket prices or exact opening hours, and remind travellers to confirm current monument/temple slots on official portals.',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = await createInteractionWithFallback(
        ai,
        'gemini-helium',
        'gemini-3.5-flash-lite',
        {
          input: prompt,
          system_instruction:
            'You are TravelMate AI, a senior India travel architect. Return realistic, logically ordered day-by-day itineraries with sensible travel pacing, realistic approximate budget ranges, nearby attractions, alternative destinations, and honest reminders to verify official opening hours and ticket fees.' +
            buildLanguageDirective(data.language),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: itineraryJsonSchema,
          },
          store: false,
        },
      );

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'No itinerary was returned by the AI model.' });
      }
      const generated = JSON.parse(stripJsonCodeFence(raw));
      return res.json({
        id: `trip-${Date.now()}`,
        destinationName: data.destination,
        startingLocation: data.startingLocation,
        daysCount: data.days,
        travellers: data.travellers,
        budgetLevel: data.budgetLevel,
        createdAt: new Date().toISOString(),
        ...generated,
      });
    } catch (err) {
      return handleGeminiError(res, err);
    }
  });

  app.post('/api/ai/modify', async (req: Request, res: Response) => {
    const parsed = modifyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Provide a clear modification instruction.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API is not configured. Add GEMINI_API_KEY in Settings > Secrets to modify itineraries.',
      });
    }

    try {
      const interaction = await createInteractionWithFallback(
        ai,
        'gemini-helium',
        'gemini-3.5-flash-lite',
        {
          input: `Here is the existing travel itinerary JSON:\n${JSON.stringify(parsed.data.currentItinerary)}\n\nModify it according to this request:\n"${parsed.data.instruction}"\nKeep the same JSON schema and realistic pacing.`,
          system_instruction:
            'You are TravelMate AI. Modify the provided itinerary JSON precisely as requested while keeping factual caution on exact hours and ticket prices.' +
            buildLanguageDirective(parsed.data.language),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: itineraryJsonSchema,
          },
          store: false,
        },
      );

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'AI returned an empty updated itinerary.' });
      }
      const updated = JSON.parse(stripJsonCodeFence(raw));
      return res.json({
        ...parsed.data.currentItinerary,
        ...updated,
      });
    } catch (err) {
      return handleGeminiError(res, err);
    }
  });

  app.post('/api/ai/chat', async (req: Request, res: Response) => {
    const parsed = chatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid chat message payload.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API is not configured. Add GEMINI_API_KEY in Settings > Secrets to chat with the AI travel assistant.',
      });
    }

    const transcript = parsed.data.messages
      .map((m) => `${m.role === 'user' ? 'Traveller' : 'TravelMate AI'}: ${m.content}`)
      .join('\n');

    const prompt = [
      parsed.data.destinationContext
        ? `Catalog destinations available on TravelMate AI: ${parsed.data.destinationContext}`
        : '',
      transcript,
      'Respond helpfully and concisely as TravelMate AI with clear bullet points where appropriate.',
    ]
      .filter(Boolean)
      .join('\n\n');

    try {
      const interaction = await createInteractionWithFallback(
        ai,
        'gemini-helium',
        'gemini-3.5-flash-lite',
        {
          input: prompt,
          system_instruction:
            'You are TravelMate AI, a knowledgeable and honest travel assistant specializing in India and worldwide exploration. Write crisp, well-structured answers using plain section headings (no decorative emojis) and short bullet lists. Never fabricate exact live opening hours or ticket prices; recommend verifying official tourism portals.' +
            buildLanguageDirective(parsed.data.language),
          store: false,
        },
      );

      return res.json({
        reply: interaction.output_text?.trim() || 'I could not generate a response right now. Please try rephrasing your question.',
      });
    } catch (err) {
      return handleGeminiError(res, err);
    }
  });

  app.post('/api/ai/suggestions', async (req: Request, res: Response) => {
    const parsed = suggestionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid destination details.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API is not configured. Add GEMINI_API_KEY in Settings > Secrets to load AI suggestions.',
      });
    }

    try {
      const interaction = await createInteractionWithFallback(
        ai,
        'gemini-helium',
        'gemini-3.5-flash-lite',
        {
          input: `Give 4 concise, practical travel tips and 2 suggested half-day pairings for visiting ${parsed.data.name} in ${parsed.data.city}, ${parsed.data.state} (${parsed.data.category}). Avoid inventing exact ticket prices or exact opening hours.`,
          system_instruction:
            'You are TravelMate AI. Respond with crisp, well-structured, truthful travel advice in plain prose and short bullets.' +
            buildLanguageDirective(parsed.data.language),
          store: false,
        },
      );
      return res.json({ suggestions: interaction.output_text?.trim() ?? '' });
    } catch (err) {
      return handleGeminiError(res, err);
    }
  });

  const routeAssistantSchema = z.object({
    prompt: z.string().trim().min(3).max(800),
    startName: z.string().trim().max(120).optional().default(''),
    endName: z.string().trim().max(120).optional().default(''),
    travelMode: z.string().trim().max(30).optional().default('CAR'),
    daysCount: z.coerce.number().int().min(1).max(21).optional().default(4),
    travellers: z.coerce.number().int().min(1).max(20).optional().default(2),
    budgetInr: z.coerce.number().min(0).max(5000000).optional().default(20000),
    currentStops: z.array(z.string().trim().max(120)).max(25).optional().default([]),
    corridorCatalog: z
      .array(
        z.object({
          id: z.string().trim().max(120),
          name: z.string().trim().max(120),
          city: z.string().trim().max(80),
          state: z.string().trim().max(80),
          category: z.string().trim().max(60),
        }),
      )
      .max(60)
      .optional()
      .default([]),
    language: z.string().trim().max(80).optional().default('English'),
  });

  const routeAssistantJsonSchema = {
    type: 'object',
    properties: {
      explanation: { type: 'string' },
      recommendedAction: {
        type: 'string',
        enum: ['add-stops', 'replace-stops', 'remove-detour', 'advice-only'],
      },
      recommendedStopIds: {
        type: 'array',
        items: { type: 'string' },
      },
      stopReasons: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            reason: { type: 'string' },
          },
          required: ['id', 'name', 'reason'],
        },
      },
      dayPlan: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            day: { type: 'integer' },
            title: { type: 'string' },
            stops: { type: 'array', items: { type: 'string' } },
            notes: { type: 'string' },
          },
          required: ['day', 'title', 'stops', 'notes'],
        },
      },
      cautionNote: { type: 'string' },
    },
    required: ['explanation', 'recommendedAction', 'recommendedStopIds', 'stopReasons', 'dayPlan', 'cautionNote'],
  };

  app.post('/api/ai/route-assistant', async (req: Request, res: Response) => {
    const parsed = routeAssistantSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter a valid route planning question.' });
    }

    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error: 'Gemini API is not configured. Add GEMINI_API_KEY in Settings > Secrets to use the AI Smart Route Assistant.',
      });
    }

    const d = parsed.data;
    const catalogList = d.corridorCatalog
      .map((c) => `- id: "${c.id}" | ${c.name} (${c.city}, ${c.state}) [${c.category}]`)
      .join('\n');

    const promptText = [
      `Traveller request: "${d.prompt}"`,
      `Current route: ${d.startName || 'Not set'} -> ${d.endName || 'Not set'}`,
      `Travel mode: ${d.travelMode} | Duration: ${d.daysCount} day(s) | Travellers: ${d.travellers} | Budget target: INR ${d.budgetInr}`,
      d.currentStops.length > 0 ? `Currently selected stops: ${d.currentStops.join(', ')}` : 'No intermediate stops selected yet.',
      catalogList
        ? `Available real catalog stops near this corridor (ONLY pick recommendedStopIds from this list):\n${catalogList}`
        : 'No corridor catalog stops supplied.',
      'Important: NEVER invent road distances, exact ETAs, train numbers, or bus departure times. State clearly that exact distances and travel times are verified on the live Google Maps route panel.',
    ].join('\n\n');

    try {
      const interaction = await createInteractionWithFallback(
        ai,
        'gemini-helium',
        'gemini-3.5-flash-lite',
        {
          input: promptText,
          system_instruction:
            'You are TravelMate AI Smart Route Assistant. Select practical intermediate stops ONLY from the supplied catalog IDs in logical geographic order, explain briefly why each suits the request, draft realistic multi-day pacing, and avoid fabricating road distances, ETAs, train numbers, or ticket prices.' +
            buildLanguageDirective(d.language),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: routeAssistantJsonSchema,
          },
          store: false,
        },
      );

      const raw = interaction.output_text?.trim();
      if (!raw) {
        return res.status(502).json({ error: 'The AI Route Assistant returned an empty response.' });
      }
      const data = JSON.parse(stripJsonCodeFence(raw));
      return res.json(data);
    } catch (err) {
      return handleGeminiError(res, err);
    }
  });

  const weatherQuerySchema = z.object({
    lat: z.coerce.number().min(-90).max(90),
    lng: z.coerce.number().min(-180).max(180),
    days: z.coerce.number().int().min(1).max(14).optional().default(7),
    refresh: z.string().optional(),
  });

  const weatherCache = new Map<string, { expiresAt: number; payload: unknown }>();
  const WEATHER_CACHE_TTL_MS = 15 * 60 * 1000;

  app.get('/api/weather', async (req: Request, res: Response) => {
    const parsed = weatherQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid lat (-90..90), lng (-180..180), and days (1..14) are required.' });
    }

    const { lat, lng, days, refresh } = parsed.data;
    const roundedLat = Number(lat.toFixed(3));
    const roundedLng = Number(lng.toFixed(3));
    const cacheKey = `${roundedLat},${roundedLng},${days}`;

    if (refresh !== '1') {
      const cached = weatherCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return res.json(cached.payload);
      }
    }

    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.searchParams.set('latitude', String(roundedLat));
    url.searchParams.set('longitude', String(roundedLng));
    url.searchParams.set('current', 'temperature_2m,wind_speed_10m,weather_code');
    url.searchParams.set('daily', 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max');
    url.searchParams.set('timezone', 'auto');
    url.searchParams.set('forecast_days', String(days));

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const upstream = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { 'User-Agent': 'TravelMate-AI/1.0' },
      });

      if (!upstream.ok) {
        return res.status(502).json({ error: 'Open-Meteo weather service did not respond cleanly. Please retry.' });
      }

      const json = (await upstream.json()) as {
        latitude?: number;
        longitude?: number;
        timezone?: string;
        current?: {
          time?: string;
          temperature_2m?: number;
          wind_speed_10m?: number;
          weather_code?: number;
        };
        daily?: {
          time?: string[];
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
          precipitation_probability_max?: Array<number | null>;
          weather_code?: number[];
        };
      };

      const times = json.daily?.time ?? [];
      const daily = times.map((date, idx) => {
        const code = Number(json.daily?.weather_code?.[idx] ?? 2);
        return {
          date,
          tempMaxC: Number(json.daily?.temperature_2m_max?.[idx] ?? 0),
          tempMinC: Number(json.daily?.temperature_2m_min?.[idx] ?? 0),
          precipitationProbabilityMax:
            json.daily?.precipitation_probability_max?.[idx] ?? null,
          weatherCode: code,
          conditionLabel: describeWmoCode(code).label,
        };
      });

      const currentCode = json.current?.weather_code;
      const payload = {
        latitude: Number(json.latitude ?? roundedLat),
        longitude: Number(json.longitude ?? roundedLng),
        timezone: json.timezone || 'UTC',
        fetchedAt: new Date().toISOString(),
        sourceAttribution: 'Weather data by Open-Meteo.com' as const,
        ...(json.current && typeof json.current.temperature_2m === 'number'
          ? {
              current: {
                temperatureC: json.current.temperature_2m,
                windSpeedKmh: Number(json.current.wind_speed_10m ?? 0),
                weatherCode: Number(currentCode ?? 2),
                conditionLabel: describeWmoCode(Number(currentCode ?? 2)).label,
                observedAt: json.current.time || new Date().toISOString(),
              },
            }
          : {}),
        daily,
      };

      weatherCache.set(cacheKey, { expiresAt: Date.now() + WEATHER_CACHE_TTL_MS, payload });
      if (weatherCache.size > 200) {
        const oldestKey = weatherCache.keys().next().value;
        if (oldestKey) weatherCache.delete(oldestKey);
      }

      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Unable to reach Open-Meteo right now. Please try again.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  // ---------------------------------------------------------
  // Reverse Geocode (for 1-tap "Use My Location" in Suggest Place form)
  // ---------------------------------------------------------
  const reverseGeoCache = new Map<string, { expiresAt: number; payload: { city: string; district: string; state: string; country: string; locationName: string } }>();
  const REVERSE_GEO_TTL_MS = 1000 * 60 * 60 * 6;
  const reverseGeoQuerySchema = z.object({
    lat: z.coerce.number().finite().min(-90).max(90),
    lng: z.coerce.number().finite().min(-180).max(180),
  });

  app.get('/api/reverse-geocode', async (req: Request, res: Response) => {
    const parsed = reverseGeoQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid latitude and longitude are required.' });
    }
    const lat = Number(parsed.data.lat.toFixed(4));
    const lng = Number(parsed.data.lng.toFixed(4));
    const cacheKey = `${lat},${lng}`;
    const hit = reverseGeoCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return res.json(hit.payload);
    }

    const endpoint = new URL('https://nominatim.openstreetmap.org/reverse');
    endpoint.searchParams.set('format', 'jsonv2');
    endpoint.searchParams.set('lat', String(lat));
    endpoint.searchParams.set('lon', String(lng));
    endpoint.searchParams.set('zoom', '14');
    endpoint.searchParams.set('addressdetails', '1');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 7000);
    try {
      const upstream = await fetch(endpoint.toString(), {
        signal: controller.signal,
        headers: {
          'User-Agent': 'TravelMateAI/1.0 (https://travelmate-ai.example; location-lookup)',
          Accept: 'application/json',
        },
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: 'Could not look up city/state right now.' });
      }
      const data = (await upstream.json()) as {
        display_name?: string;
        address?: Record<string, string | undefined>;
      };
      const addr = data.address ?? {};
      const city =
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.county ||
        addr.state_district ||
        '';
      const district = addr.state_district || addr.county || city;
      const state = addr.state || addr.region || '';
      const country = addr.country || 'India';
      const locationName =
        data.display_name?.slice(0, 200) ||
        [city, state, country].filter(Boolean).join(', ');

      const payload = { city, district, state, country, locationName };
      reverseGeoCache.set(cacheKey, { expiresAt: Date.now() + REVERSE_GEO_TTL_MS, payload });
      if (reverseGeoCache.size > 500) {
        const oldestKey = reverseGeoCache.keys().next().value;
        if (oldestKey) reverseGeoCache.delete(oldestKey);
      }
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Location lookup timed out.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Safe Google Maps / OpenStreetMap link resolver (handles maps.app.goo.gl short links)
  const ALLOWED_MAP_LINK_HOSTS = new Set([
    'maps.app.goo.gl',
    'goo.gl',
    'google.com',
    'www.google.com',
    'maps.google.com',
    'google.co.in',
    'www.google.co.in',
    'maps.google.co.in',
    'openstreetmap.org',
    'www.openstreetmap.org',
  ]);
  const resolveMapLinkSchema = z.object({
    url: z.string().trim().min(10).max(1000),
  });
  const resolveMapLinkCache = new Map<
    string,
    {
      expiresAt: number;
      payload: {
        resolvedUrl: string;
        latitude: number | null;
        longitude: number | null;
        placeName: string;
      };
    }
  >();

  function extractCoordsFromMapUrl(rawUrl: string): { latitude: number; longitude: number } | null {
    const patterns = [
      /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
      /[?&](?:q|query|ll)=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/,
      /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
      /#map=\d+\/(-?\d+(?:\.\d+)?)\/(-?\d+(?:\.\d+)?)/,
    ];
    for (const re of patterns) {
      const m = rawUrl.match(re);
      if (!m) continue;
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        return { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)) };
      }
    }
    try {
      const u = new URL(rawUrl);
      const mlat = Number(u.searchParams.get('mlat'));
      const mlon = Number(u.searchParams.get('mlon'));
      if (Number.isFinite(mlat) && Number.isFinite(mlon) && mlat >= -90 && mlat <= 90 && mlon >= -180 && mlon <= 180) {
        return { latitude: Number(mlat.toFixed(6)), longitude: Number(mlon.toFixed(6)) };
      }
    } catch {
      // Ignore malformed URL
    }
    return null;
  }

  function extractNameFromMapUrl(rawUrl: string): string {
    const placeMatch = rawUrl.match(/\/maps\/place\/([^/@?#]+)/i);
    if (placeMatch?.[1]) {
      try {
        const decoded = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
        const cleaned = decoded.split(',')[0]?.trim() ?? '';
        if (cleaned.length >= 2 && !/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(decoded)) {
          return cleaned.slice(0, 120);
        }
      } catch {
        // Ignore malformed encoding
      }
    }
    try {
      const u = new URL(rawUrl);
      const q = (u.searchParams.get('q') || u.searchParams.get('query') || '').trim();
      if (q && !/^-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?$/.test(q)) {
        return (q.split(',')[0] ?? q).trim().slice(0, 120);
      }
    } catch {
      // Ignore
    }
    return '';
  }

  app.get('/api/resolve-map-link', async (req: Request, res: Response) => {
    const parsed = resolveMapLinkSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Paste a valid Google Maps link.' });
    }
    const rawUrl = parsed.data.url;
    let currentUrl: URL;
    try {
      currentUrl = new URL(rawUrl);
    } catch {
      return res.status(400).json({ error: 'Invalid map URL.' });
    }
    if (currentUrl.protocol !== 'https:' || !ALLOWED_MAP_LINK_HOSTS.has(currentUrl.hostname.toLowerCase())) {
      return res.status(400).json({ error: 'Only https:// Google Maps or OpenStreetMap links are supported.' });
    }

    const hit = resolveMapLinkCache.get(rawUrl);
    if (hit && hit.expiresAt > Date.now()) {
      return res.json(hit.payload);
    }

    let resolvedUrl = currentUrl.toString();
    let coords = extractCoordsFromMapUrl(resolvedUrl);
    let placeName = extractNameFromMapUrl(resolvedUrl);

    // Only follow redirects for short/redirect links when coords or name are missing
    if ((!coords || !placeName) && (currentUrl.hostname.toLowerCase() === 'maps.app.goo.gl' || currentUrl.hostname.toLowerCase() === 'goo.gl')) {
      for (let hop = 0; hop < 5; hop += 1) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 5000);
        try {
          const resp = await fetch(resolvedUrl, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
            headers: { 'User-Agent': 'TravelMateAI/1.0 (map-link-resolver)' },
          });
          const loc = resp.headers.get('location');
          if (!loc || resp.status < 300 || resp.status >= 400) break;
          const next = new URL(loc, resolvedUrl);
          if (next.protocol !== 'https:' || !ALLOWED_MAP_LINK_HOSTS.has(next.hostname.toLowerCase())) {
            break;
          }
          resolvedUrl = next.toString();
          coords = extractCoordsFromMapUrl(resolvedUrl) ?? coords;
          placeName = extractNameFromMapUrl(resolvedUrl) || placeName;
          if (coords && placeName) break;
        } catch {
          break;
        } finally {
          clearTimeout(timeout);
        }
      }
    }

    const payload = {
      resolvedUrl,
      latitude: coords?.latitude ?? null,
      longitude: coords?.longitude ?? null,
      placeName,
    };
    resolveMapLinkCache.set(rawUrl, { expiresAt: Date.now() + 1000 * 60 * 60 * 6, payload });
    if (resolveMapLinkCache.size > 400) {
      const oldest = resolveMapLinkCache.keys().next().value;
      if (oldest) resolveMapLinkCache.delete(oldest);
    }
    return res.json(payload);
  });

  // Free global place autocomplete powered by OpenStreetMap Photon (no API key required)
  const placeSearchCache = new Map<
    string,
    { expiresAt: number; payload: { results: Array<Record<string, unknown>> } }
  >();
  const PLACE_SEARCH_TTL_MS = 10 * 60 * 1000;
  const placeSearchSchema = z.object({
    q: z.string().trim().min(2).max(120),
    indiaOnly: z.enum(['0', '1']).optional().default('0'),
  });

  app.get('/api/place-search', async (req: Request, res: Response) => {
    const parsed = placeSearchSchema.safeParse(req.query);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter at least 2 characters to search.' });
    }
    const { q, indiaOnly } = parsed.data;
    const cacheKey = `${indiaOnly}:${q.toLowerCase()}`;
    const hit = placeSearchCache.get(cacheKey);
    if (hit && hit.expiresAt > Date.now()) {
      return res.json(hit.payload);
    }

    const endpoint = new URL('https://photon.komoot.io/api/');
    endpoint.searchParams.set('q', indiaOnly === '1' ? `${q}, India` : q);
    endpoint.searchParams.set('limit', '8');
    if (indiaOnly === '1') {
      endpoint.searchParams.set('bbox', '68.1,6.5,97.4,37.1');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    try {
      const upstream = await fetch(endpoint.toString(), {
        signal: controller.signal,
        headers: { 'User-Agent': 'TravelMateAI/1.0', Accept: 'application/json' },
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: 'Place search is temporarily unavailable.' });
      }
      const data = (await upstream.json()) as {
        features?: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: {
            osm_id?: number;
            osm_type?: string;
            name?: string;
            city?: string;
            town?: string;
            village?: string;
            county?: string;
            district?: string;
            state?: string;
            country?: string;
            countrycode?: string;
          };
        }>;
      };

      const seen = new Set<string>();
      const results: Array<Record<string, unknown>> = [];
      for (const f of data.features ?? []) {
        const coords = f.geometry?.coordinates;
        const p = f.properties ?? {};
        if (!coords || coords.length < 2) continue;
        const [lng, lat] = coords;
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        if (indiaOnly === '1' && p.countrycode && p.countrycode.toUpperCase() !== 'IN') continue;

        const placeName = (p.name || p.city || p.town || p.village || '').trim();
        if (!placeName) continue;
        const city = (p.city || p.town || p.village || p.county || placeName).trim();
        const district = (p.county || p.district || city).trim();
        const state = (p.state || '').trim();
        const country = (p.country || 'India').trim();
        const dedupKey = `${placeName.toLowerCase()}|${city.toLowerCase()}|${state.toLowerCase()}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        results.push({
          placeName,
          formattedAddress: [placeName, city !== placeName ? city : '', state, country]
            .filter(Boolean)
            .join(', '),
          city,
          district,
          state,
          country,
          latitude: Number(lat.toFixed(6)),
          longitude: Number(lng.toFixed(6)),
          placeId: p.osm_id ? `osm-${p.osm_type ?? 'N'}-${p.osm_id}` : '',
        });
        if (results.length >= 6) break;
      }

      const payload = { results };
      placeSearchCache.set(cacheKey, { expiresAt: Date.now() + PLACE_SEARCH_TTL_MS, payload });
      if (placeSearchCache.size > 400) {
        const oldest = placeSearchCache.keys().next().value;
        if (oldest) placeSearchCache.delete(oldest);
      }
      return res.json(payload);
    } catch {
      return res.status(502).json({ error: 'Place search timed out.' });
    } finally {
      clearTimeout(timeout);
    }
  });

  // Free OpenStreetMap attraction geocoder (Photon) with proximity bias & 24h cache
  const geocodeAttrCache = new Map<
    string,
    { expiresAt: number; payload: { lat: number; lng: number; displayName: string } | null }
  >();
  const GEOCODE_ATTR_TTL_MS = 24 * 60 * 60 * 1000;
  const geocodeAttrSchema = z.object({
    destinationId: z.string().min(1).max(120),
    lat: z.number().finite().min(-90).max(90),
    lng: z.number().finite().min(-180).max(180),
    city: z.string().max(120).optional().default(''),
    state: z.string().max(120).optional().default(''),
    country: z.string().max(120).optional().default('India'),
    names: z.array(z.string().min(1).max(160)).min(1).max(15),
  });

  const haversineKmServer = (lat1: number, lng1: number, lat2: number, lng2: number): number => {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const dLat = toRad(lat2 - lat1);
    const dLng = toRad(lng2 - lng1);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };

  const cleanAttrQueryServer = (raw: string): string =>
    raw
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\s+(?:nearby|region|trail|viewpoint area|corridor)$/i, '')
      .replace(/\s+across\s+the\s+.+$/i, '')
      .replace(/\s+and\s+local\s+sights$/i, '')
      .replace(/\s+/g, ' ')
      .trim();

  const hasSharedKeyword = (query: string, candidateName: string): boolean => {
    const genericWords = new Set([
      'with', 'from', 'near', 'area', 'main', 'view', 'local', 'nearby', 'india',
      'mausoleum', 'tomb', 'temple', 'mosque', 'masjid', 'church', 'shrine', 'fort',
      'palace', 'garden', 'gardens', 'park', 'lake', 'beach', 'river', 'falls',
      'waterfall', 'caves', 'cave', 'hill', 'hills', 'peak', 'point', 'viewpoint',
      'viewpoints', 'hall', 'gate', 'gateway', 'tower', 'statue', 'museum', 'rock',
      'steps', 'trail', 'terrace', 'bridge', 'bazaar', 'market', 'markets', 'shore',
      'promenade', 'tank', 'sanctum', 'pillar', 'pillars', 'wall', 'walls', 'lower',
      'upper', 'evening', 'sunrise', 'sunset', 'golden', 'four', 'sandstone', 'red',
      'white', 'blue', 'coastal', 'island', 'corridor', 'heritage', 'scenic',
      'guided', 'tour', 'live', 'stage', 'shows', 'cafe', 'cafes', 'chai', 'zone',
      'gallery', 'galleries', 'viewing', 'crest', 'base', 'pool', 'national',
      'botanical', 'adventure', 'natural', 'arch', 'cardinal', 'gopurams', 'lotus',
      'backwater', 'houseboats', 'elephant', 'camp', 'painted', 'illumination',
      'mantapa', 'portico', 'pavilion', 'ropeway', 'rail', 'railway', 'mountain',
      'double', 'decker', 'root', 'stone', 'chariot', 'sculpted', 'dolerite',
      'acoustic', 'clapping', 'shoreline', 'ramparts', 'lighthouse', 'ferry',
      'coffee', 'tribal', 'cascade', 'water', 'forest', 'valley', 'gorge',
    ]);
    const qWords = query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !genericWords.has(w));
    const cand = candidateName.toLowerCase();
    return qWords.length > 0 && qWords.some((w) => cand.includes(w));
  };

  app.post('/api/geocode-attractions', async (req: Request, res: Response) => {
    const parsed = geocodeAttrSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid attraction geocoding request.' });
    }
    const { destinationId, lat, lng, city, country, names } = parsed.data;
    const coords: Record<string, { lat: number; lng: number; displayName: string } | null> = {};
    const queue = Array.from(new Set(names.map((n) => n.trim()).filter(Boolean)));
    const MAX_DIST_KM = 45;

    const lookupOne = async (rawName: string) => {
      const cacheKey = `${destinationId}:${rawName.toLowerCase()}`;
      const hit = geocodeAttrCache.get(cacheKey);
      if (hit && hit.expiresAt > Date.now()) {
        coords[rawName] = hit.payload;
        return;
      }
      const cleaned = cleanAttrQueryServer(rawName);
      if (!cleaned || cleaned.length < 3 || /heritage and local sights|scenic corridor/i.test(rawName)) {
        coords[rawName] = null;
        return;
      }

      const q = [cleaned, city, country].filter(Boolean).join(', ');
      const url = new URL('https://photon.komoot.io/api/');
      url.searchParams.set('q', q);
      url.searchParams.set('lat', String(lat));
      url.searchParams.set('lon', String(lng));
      url.searchParams.set('limit', '3');

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      let resolved: { lat: number; lng: number; displayName: string } | null = null;
      try {
        const upstream = await fetch(url.toString(), {
          signal: controller.signal,
          headers: { 'User-Agent': 'TravelMateAI/1.0', Accept: 'application/json' },
        });
        if (upstream.ok) {
          const data = (await upstream.json()) as {
            features?: Array<{
              geometry?: { coordinates?: [number, number] };
              properties?: { name?: string; city?: string; state?: string; osm_value?: string };
            }>;
          };
          for (const f of data.features ?? []) {
            const pair = f.geometry?.coordinates;
            const props = f.properties ?? {};
            if (!pair || pair.length < 2) continue;
            const [fLng, fLat] = pair;
            if (!Number.isFinite(fLat) || !Number.isFinite(fLng)) continue;
            if (props.osm_value && ['city', 'state', 'country', 'administrative'].includes(props.osm_value)) {
              continue;
            }
            const dist = haversineKmServer(lat, lng, fLat, fLng);
            if (dist > MAX_DIST_KM) continue;
            if (!props.name || !hasSharedKeyword(cleaned, props.name)) continue;
            resolved = {
              lat: Number(fLat.toFixed(6)),
              lng: Number(fLng.toFixed(6)),
              displayName: [props.name, props.city || city].filter(Boolean).join(', ').slice(0, 180),
            };
            break;
          }
        }
      } catch {
        resolved = null;
      } finally {
        clearTimeout(timeout);
      }

      geocodeAttrCache.set(cacheKey, { expiresAt: Date.now() + GEOCODE_ATTR_TTL_MS, payload: resolved });
      if (geocodeAttrCache.size > 1500) {
        const oldest = geocodeAttrCache.keys().next().value;
        if (oldest) geocodeAttrCache.delete(oldest);
      }
      coords[rawName] = resolved;
    };

    let cursor = 0;
    const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
      while (cursor < queue.length) {
        const nextName = queue[cursor++];
        if (nextName) await lookupOne(nextName);
      }
    });
    await Promise.all(workers);

    return res.json({ coords });
  });

  // ---------------------------------------------------------
  // Optional WhatsApp Notification Proxy (Server-side only)
  // Default mode: In-app Firebase Admin Dashboard notifications.
  // CallMeBot is optional (currently paused when slots are full).
  // Paid providers (Meta WhatsApp Cloud API & Twilio) are disabled.
  // ---------------------------------------------------------
  type WhatsAppProvider = 'callmebot' | 'none';
  const PAID_WHATSAPP_PROVIDERS_ENABLED = false;

  function getWhatsAppConfig(): {
    configured: boolean;
    provider: WhatsAppProvider;
    phone: string;
    mode: 'in-app' | 'in-app+whatsapp';
    callmebotStatus: 'active' | 'optional-unconfigured';
    metaCloudEnabled: boolean;
    twilioEnabled: boolean;
  } {
    const phone = (process.env.WHATSAPP_NOTIFY_PHONE ?? '').replace(/\D+/g, '');
    const callmebotKey = (process.env.CALLMEBOT_API_KEY ?? '').trim();
    const validPhone = /^\d{8,15}$/.test(phone);

    if (validPhone && callmebotKey) {
      return {
        configured: true,
        provider: 'callmebot',
        phone,
        mode: 'in-app+whatsapp',
        callmebotStatus: 'active',
        metaCloudEnabled: PAID_WHATSAPP_PROVIDERS_ENABLED,
        twilioEnabled: PAID_WHATSAPP_PROVIDERS_ENABLED,
      };
    }

    return {
      configured: false,
      provider: 'none',
      phone: '',
      mode: 'in-app',
      callmebotStatus: 'optional-unconfigured',
      metaCloudEnabled: PAID_WHATSAPP_PROVIDERS_ENABLED,
      twilioEnabled: PAID_WHATSAPP_PROVIDERS_ENABLED,
    };
  }

  async function sendWhatsAppNotification(
    messageText: string,
  ): Promise<{ sent: boolean; configured: boolean; provider: WhatsAppProvider; mode: 'in-app' | 'in-app+whatsapp'; error?: string }> {
    const cfg = getWhatsAppConfig();
    if (!cfg.configured) {
      return { sent: false, configured: false, provider: 'none', mode: 'in-app' };
    }

    const safeText = messageText.slice(0, 1400);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 9000);

    try {
      // Optional free CallMeBot WhatsApp alert (activated automatically only when env vars are set)
      const apiKey = (process.env.CALLMEBOT_API_KEY ?? '').trim();
      const url = new URL('https://api.callmebot.com/whatsapp.php');
      url.searchParams.set('phone', cfg.phone);
      url.searchParams.set('text', safeText);
      url.searchParams.set('apikey', apiKey);

      const resp = await fetch(url.toString(), {
        method: 'GET',
        signal: controller.signal,
        headers: { 'User-Agent': 'TravelMateAI/1.0' },
      });
      if (!resp.ok) {
        console.warn('[whatsapp] CallMeBot responded', resp.status);
        return {
          sent: false,
          configured: true,
          provider: 'callmebot',
          mode: 'in-app+whatsapp',
          error: `Provider error (${resp.status})`,
        };
      }
      return { sent: true, configured: true, provider: 'callmebot', mode: 'in-app+whatsapp' };
    } catch (err) {
      console.warn('[whatsapp] send failed:', err instanceof Error ? err.message : err);
      return {
        sent: false,
        configured: true,
        provider: cfg.provider,
        mode: cfg.mode,
        error: 'Could not reach optional WhatsApp provider.',
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  // Firebase ID token verifier using Google's public x509 certs (no IAM or extra packages needed)
  let firebaseCertCache: { certs: Record<string, string>; expiresAt: number } | null = null;
  let firebaseProjectId = '';
  try {
    const fbCfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(fbCfgPath)) {
      const parsedCfg = JSON.parse(fs.readFileSync(fbCfgPath, 'utf-8')) as { projectId?: string };
      firebaseProjectId = (parsedCfg.projectId ?? '').trim();
    }
  } catch {
    firebaseProjectId = '';
  }

  const adminAllowlist = buildAdminAllowlist({
    ADMIN_OWNER_EMAILS: process.env.ADMIN_OWNER_EMAILS,
    ADMIN_OWNER_UIDS: process.env.ADMIN_OWNER_UIDS,
  });

  async function verifyAdminBearerToken(authHeader: string | undefined): Promise<AdminAuthDecision> {
    if (!authHeader || !authHeader.startsWith('Bearer ') || !firebaseProjectId) {
      return { ok: false, status: 401, reason: 'Authentication required.' };
    }
    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      return { ok: false, status: 401, reason: 'Malformed authentication token.' };
    }

    try {
      const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
        alg?: string;
        kid?: string;
      };
      const payload = JSON.parse(
        Buffer.from(parts[1], 'base64url').toString('utf8'),
      ) as FirebaseTokenPayload;

      if (header.alg !== 'RS256' || !header.kid) {
        return { ok: false, status: 401, reason: 'Unsupported token algorithm or key ID.' };
      }

      if (!firebaseCertCache || firebaseCertCache.expiresAt <= Date.now()) {
        const resp = await fetch('https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com');
        if (!resp.ok) {
          return { ok: false, status: 401, reason: 'Unable to fetch signing certificates.' };
        }
        const certs = (await resp.json()) as Record<string, string>;
        firebaseCertCache = { certs, expiresAt: Date.now() + 1000 * 60 * 60 };
      }

      const cert = firebaseCertCache.certs[header.kid];
      if (!cert) {
        return { ok: false, status: 401, reason: 'Unknown signing key ID.' };
      }

      const verifier = crypto.createVerify('RSA-SHA256');
      verifier.update(`${parts[0]}.${parts[1]}`);
      verifier.end();
      const signatureValid = verifier.verify(cert, Buffer.from(parts[2], 'base64url'));
      if (!signatureValid) {
        return { ok: false, status: 401, reason: 'Invalid token signature.' };
      }

      return evaluateAdminClaims(payload, firebaseProjectId, adminAllowlist);
    } catch {
      return { ok: false, status: 401, reason: 'Token verification failed.' };
    }
  }

  // Server-side owner-only admin authorization check (never trust client roles or localStorage)
  app.get('/api/admin/verify', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const decision = await verifyAdminBearerToken(req.headers.authorization);
    if (!decision.ok) {
      return res.status(decision.status).json({
        authorized: false,
        error: decision.reason,
      });
    }
    return res.status(200).json({
      authorized: true,
      uid: decision.uid,
      email: decision.email,
      method: decision.method,
    });
  });

  // Server-side passkey gate for the hidden triple-click logo shortcut.
  // Only unlocks navigation to /admin/login — real Firebase owner auth is still strictly required.
  const passkeyRateMap = new Map<string, number[]>();
  const PASSKEY_WINDOW_MS = 10 * 60 * 1000;
  const PASSKEY_MAX_ATTEMPTS = 5;
  const passkeyBodySchema = z.object({
    passkey: z.string().trim().min(1).max(64),
  });

  app.post('/api/admin/passkey', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const configured = (process.env.ADMIN_PORTAL_PASSKEY ?? '').trim();
    if (!configured) {
      return res.status(503).json({
        ok: false,
        error: 'Admin portal passkey is not configured yet on the server (set ADMIN_PORTAL_PASSKEY in Vercel Environment Variables).',
      });
    }

    const ip =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]
        : req.ip) || 'unknown';
    const now = Date.now();
    const recent = (passkeyRateMap.get(ip) ?? []).filter((ts) => now - ts < PASSKEY_WINDOW_MS);
    if (recent.length >= PASSKEY_MAX_ATTEMPTS) {
      return res.status(429).json({
        ok: false,
        error: 'Too many attempts. Please wait a few minutes and try again.',
      });
    }
    recent.push(now);
    passkeyRateMap.set(ip, recent);

    const parsed = passkeyBodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Please enter the passkey.' });
    }

    const submittedBuf = Buffer.from(parsed.data.passkey, 'utf8');
    const expectedBuf = Buffer.from(configured, 'utf8');
    const matched =
      submittedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(submittedBuf, expectedBuf);

    if (!matched) {
      return res.status(403).json({ ok: false, error: 'Incorrect passkey.' });
    }

    passkeyRateMap.delete(ip);
    return res.status(200).json({ ok: true, redirectTo: '/admin/login' });
  });

  // Simple in-memory per-IP rate limiter for WhatsApp submission alerts
  const notifyRateMap = new Map<string, number[]>();
  const NOTIFY_WINDOW_MS = 10 * 60 * 1000;
  const NOTIFY_MAX_PER_WINDOW = 5;

  function checkNotifyRateLimit(req: Request): boolean {
    const fwd = req.headers['x-forwarded-for'];
    const clientIp =
      (typeof fwd === 'string' ? fwd.split(',')[0].trim() : '') ||
      req.socket.remoteAddress ||
      'unknown';
    const now = Date.now();
    const recent = (notifyRateMap.get(clientIp) ?? []).filter((ts) => now - ts < NOTIFY_WINDOW_MS);
    if (recent.length >= NOTIFY_MAX_PER_WINDOW) {
      return false;
    }
    recent.push(now);
    notifyRateMap.set(clientIp, recent);
    if (notifyRateMap.size > 1000) {
      const oldestKey = notifyRateMap.keys().next().value;
      if (oldestKey) notifyRateMap.delete(oldestKey);
    }
    return true;
  }

  const placeNotifySchema = z.object({
    suggestionId: z.string().trim().regex(/^[a-zA-Z0-9_\-]{6,64}$/),
    placeName: z.string().trim().min(2).max(140),
    category: z.string().trim().min(2).max(50),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    country: z.string().trim().max(80).optional().default('India'),
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
    description: z.string().trim().max(1200).optional().default(''),
    attractionNames: z.array(z.string().trim().max(140)).max(10).optional().default([]),
    mapLink: z.string().trim().max(500).optional().default(''),
  });

  app.get('/api/notify/whatsapp-status', (_req: Request, res: Response) => {
    const cfg = getWhatsAppConfig();
    return res.json({
      configured: cfg.configured,
      provider: cfg.provider,
      mode: cfg.mode,
      callmebotStatus: cfg.callmebotStatus,
      metaCloudEnabled: cfg.metaCloudEnabled,
      twilioEnabled: cfg.twilioEnabled,
    });
  });

  app.post('/api/notify/place-suggestion', async (req: Request, res: Response) => {
    const parsed = placeNotifySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ sent: false, error: 'Invalid suggestion notification payload.' });
    }
    if (!checkNotifyRateLimit(req)) {
      return res.status(429).json({ sent: false, error: 'Too many notifications sent recently. Please try later.' });
    }
    const text = formatWhatsAppSuggestionMessage(parsed.data);
    const result = await sendWhatsAppNotification(text);
    return res.json(result);
  });

  app.post('/api/notify/whatsapp-test', async (req: Request, res: Response) => {
    const authCheck = await verifyAdminBearerToken(req.headers.authorization);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ sent: false, error: authCheck.reason });
    }
    const testText = [
      'TravelMate AI — Test WhatsApp Alert',
      'Your instant place submission alerts are connected and working.',
      `Sent at: ${new Date().toISOString()}`,
    ].join('\n');
    const result = await sendWhatsAppNotification(testText);
    return res.status(result.sent ? 200 : result.configured ? 502 : 400).json(result);
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API endpoint not found.' });
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        return res.sendFile(indexHtml);
      }
      return res.status(404).send('Build output not found. Run npm run build first.');
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TravelMate AI server running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start TravelMate AI server:', err);
    process.exit(1);
  });
}
