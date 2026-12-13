/** Choosing an English caption track and recognizing caption URLs. Pure functions. */
import type { CaptionTrack } from '../../shared/types';

const isEnglish = (code: string) => /^en(-|$)/i.test(code);

/**
 * Prefers uploaded English captions (usually better punctuated and timed) over auto-generated ones,
 * and plain "en" / "en-US" / "en-GB" over other English variants.
 */
export function pickEnglishTrack(tracks: CaptionTrack[]): CaptionTrack | null {
  const english = tracks.filter((t) => isEnglish(t.languageCode));
  if (!english.length) return null;
  const score = (t: CaptionTrack) =>
    (t.kind === 'asr' ? 0 : 100)
    + (/^en(-(US|GB))?$/i.test(t.languageCode) ? 10 : 0)
    // Tracks named e.g. "English - CC1" or with a vssId starting "." are the main uploaded track.
    + (t.vssId?.startsWith('.') ? 5 : 0);
  return [...english].sort((a, b) => score(b) - score(a))[0];
}

/** The video id of a watch page URL, or null for any other YouTube page. */
export function getVideoId(href: string): string | null {
  try {
    const u = new URL(href);
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
    if (u.pathname === '/watch') return u.searchParams.get('v');
    const live = /^\/live\/([\w-]{6,})/.exec(u.pathname);
    return live ? live[1] : null;
  } catch {
    return null;
  }
}

/** Video id of a YouTube Shorts page (youtube.com/shorts/<id>), else null. */
export function getShortsId(href: string): string | null {
  try {
    const u = new URL(href);
    if (!/(^|\.)youtube\.com$/.test(u.hostname)) return null;
    const m = /^\/shorts\/([\w-]{6,})/.exec(u.pathname);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

export interface TimedtextInfo { videoId: string | null; lang: string | null; asr: boolean; translated: boolean }

export function parseTimedtextUrl(url: string): TimedtextInfo | null {
  try {
    const u = new URL(url, 'https://www.youtube.com');
    if (!u.pathname.includes('/api/timedtext')) return null;
    return {
      videoId: u.searchParams.get('v'),
      lang: u.searchParams.get('lang'),
      asr: u.searchParams.get('kind') === 'asr',
      translated: u.searchParams.has('tlang'),
    };
  } catch {
    return null;
  }
}

/** True when a captured caption response is the English track we want for this video. */
export function matchesTrack(url: string, videoId: string, track: CaptionTrack): boolean {
  const info = parseTimedtextUrl(url);
  if (!info || info.videoId !== videoId || info.translated || !info.lang) return false;
  return info.lang === track.languageCode && info.asr === (track.kind === 'asr');
}

/** Looser match used as a fallback: any original-language English track of this video. */
export function isEnglishCaptionFor(url: string, videoId: string): boolean {
  const info = parseTimedtextUrl(url);
  return !!info && info.videoId === videoId && !info.translated && !!info.lang && isEnglish(info.lang);
}

export function withFormat(url: string, fmt: string): string {
  const u = new URL(url, 'https://www.youtube.com');
  u.searchParams.set('fmt', fmt);
  return u.href;
}
