/**
 * Google Translate's free web address (the one translate.google.com's own widgets use).
 *
 * Chosen by the user as the no-cost alternative to the official Cloud Translation API. It is NOT an official
 * API: no key, no contract, no quota you can see. Google may rate-limit or change it at any time; when that
 * happens Kalima shows a clear error (and the official API stays available in settings). Nothing but the text
 * to translate is sent — no key, no cookies (credentials: 'omit'), no video information.
 */
import { decodeEntities } from '../content/captions/parse';
import { TranslationError } from './google';

export const FREE_ENDPOINT = 'https://translate.googleapis.com/translate_a/t';
/** Kept well under what the web widget itself sends, to stay a polite client. */
export const FREE_MAX_SEGMENTS = 40;
export const FREE_MAX_CHARS = 3500;

export async function freeTranslate(texts: string[], target = 'ar', source = 'en', fetchImpl: typeof fetch = fetch): Promise<string[]> {
  const url = `${FREE_ENDPOINT}?client=gtx&sl=${encodeURIComponent(source)}&tl=${encodeURIComponent(target)}`;
  const body = new URLSearchParams();
  for (const t of texts) body.append('q', t);
  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: body.toString(),
      credentials: 'omit',
    });
  } catch (e) {
    throw new TranslationError('network', e instanceof Error ? e.message : String(e), true);
  }
  if (!res.ok) {
    // 429 = too many requests; 403/503 = Google is refusing automated use for a while.
    throw new TranslationError('free-blocked', `HTTP ${res.status}`, true);
  }
  let data: unknown;
  try { data = await res.json(); } catch { throw new TranslationError('free-blocked', 'Response was not JSON (the free service may have changed).'); }
  // One string per input line; some variants return [text, detectedLanguage] pairs instead.
  const list = Array.isArray(data) ? data.map((x) => (Array.isArray(x) ? x[0] : x)) : null;
  if (!list || list.length !== texts.length || list.some((x) => typeof x !== 'string')) {
    throw new TranslationError('free-blocked', 'Unexpected response (the free service may have changed).');
  }
  return (list as string[]).map((s) => decodeEntities(s));
}
