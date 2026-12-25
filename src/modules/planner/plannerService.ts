import type { ChatMessage, GeneratedItinerary } from '../../types/domain';
import type { PlannerFormInput } from '../destinations/validation';

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload?.error || `Request failed with status ${res.status}`);
  }
  return payload as T;
}

export async function generateItineraryApi(
  input: PlannerFormInput & { groundingNote?: string; language?: string },
): Promise<GeneratedItinerary> {
  return postJson<GeneratedItinerary>('/api/ai/itinerary', input);
}

export async function modifyItineraryApi(
  currentItinerary: GeneratedItinerary,
  instruction: string,
  language?: string,
): Promise<GeneratedItinerary> {
  return postJson<GeneratedItinerary>('/api/ai/modify', {
    currentItinerary,
    instruction,
    language,
  });
}

export async function sendChatMessageApi(
  messages: Pick<ChatMessage, 'role' | 'content'>[],
  destinationContext: string,
  language?: string,
): Promise<string> {
  const result = await postJson<{ reply: string }>('/api/ai/chat', {
    messages,
    destinationContext,
    language,
  });
  return result.reply;
}

export async function fetchDestinationSuggestionsApi(params: {
  name: string;
  state: string;
  city: string;
  category: string;
  language?: string;
}): Promise<string> {
  const result = await postJson<{ suggestions: string }>('/api/ai/suggestions', params);
  return result.suggestions;
}
