/**
 * Google Cloud Translation API — Basic edition (v2), the edition that accepts API keys.
 * (v3 "Advanced" requires OAuth / service-account credentials, which cannot be kept secret inside an
 * extension.) Docs: https://cloud.google.com/translate/docs/reference/rest/v2/translate
 */
import { decodeEntities } from '../content/captions/parse';
import type { TranslationErrorCode } from '../shared/translation-types';

export const GOOGLE_ENDPOINT = 'https://translation.googleapis.com/language/translate/v2';
/** Google's limits are 128 segments per request; it recommends at most 5,000 characters. */
export const MAX_SEGMENTS = 100;
export const MAX_CHARS = 4500;

export class TranslationError extends Error {
  constructor(public code: TranslationErrorCode, message: string, public retryable = false) {
    super(message);
  }
}

/** Splits texts into request-sized batches, keeping order. */
export function makeBatches(texts: string[], maxSegments = MAX_SEGMENTS, maxChars = MAX_CHARS): string[][] {
  const batches: string[][] = [];
  let cur: string[] = [];
  let chars = 0;
  for (const t of texts) {
    if (cur.length && (cur.length >= maxSegments || chars + t.length > maxChars)) {
      batches.push(cur);
      cur = [];
      chars = 0;
    }
    cur.push(t);
    chars += t.length;
  }
  if (cur.length) batches.push(cur);
  return batches;
}

/** Turns a Google error response into one of Kalima's error codes. */
export function classifyGoogleError(status: number, body: unknown): TranslationError {
  const err = (body as { error?: { message?: string; status?: string; errors?: { reason?: string }[]; details?: { reason?: string }[] } })?.error;
  const message = err?.message ?? `HTTP ${status}`;
  const reasons = [
    ...(err?.errors ?? []).map((e) => e.reason ?? ''),
    ...(err?.details ?? []).map((d) => d.reason ?? ''),
    err?.status ?? '',
  ].join(' ');
  const hay = `${reasons} ${message}`;
  if (/API_KEY_INVALID|keyInvalid|API key not valid/i.test(hay)) return new TranslationError('invalid-key', message);
  if (/BILLING|billing/i.test(hay)) return new TranslationError('billing', message);
  if (/SERVICE_DISABLED|accessNotConfigured|has not been used|is disabled/i.test(hay)) return new TranslationError('api-disabled', message);
  if (/API_KEY_.*BLOCKED|referer|referrer|ipRefererBlocked|are blocked/i.test(hay)) return new TranslationError('key-restricted', message);
  if (status === 429 || /RATE_LIMIT|rateLimitExceeded|quota|RESOURCE_EXHAUSTED|userRateLimit/i.test(hay)) return new TranslationError('quota', message, true);
  if (status === 400 && /API key/i.test(hay)) return new TranslationError('invalid-key', message);
  if (status >= 500) return new TranslationError('unknown', message, true);
  return new TranslationError('unknown', message);
}

/** One request to Google. `texts` must already fit in one batch. */
export async function googleTranslate(key: string, texts: string[], target = 'ar', source = 'en', fetchImpl: typeof fetch = fetch): Promise<string[]> {
  let res: Response;
  try {
    res = await fetchImpl(GOOGLE_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        // Header instead of ?key= so the key never appears in URLs or logs.
        'X-Goog-Api-Key': key,
      },
      body: JSON.stringify({ q: texts, source, target, format: 'text' }),
    });
  } catch (e) {
    throw new TranslationError('network', e instanceof Error ? e.message : String(e), true);
  }
  let body: unknown = null;
  try { body = await res.json(); } catch { /* non-JSON error page */ }
  if (!res.ok) throw classifyGoogleError(res.status, body);
  const list = (body as { data?: { translations?: { translatedText?: string }[] } })?.data?.translations;
  if (!Array.isArray(list) || list.length !== texts.length) {
    throw new TranslationError('unknown', 'Unexpected response from Google Cloud Translation.');
  }
  return list.map((t) => decodeEntities(String(t.translatedText ?? '')));
}
