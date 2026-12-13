/**
 * Spaced repetition: a simple SM-2 variant with two answers (Remembered / Forgot).
 *
 * - Remembered (SM-2 quality 4): repetitions + 1; interval 1 day, then 6 days, then interval × ease.
 *   Ease is unchanged at quality 4 in SM-2.
 * - Forgot (lapse): repetitions back to 0, interval 1 day, ease − 0.20 (never below 1.3), lapses + 1.
 *   (Classic SM-2 would cut ease by 0.54 on every failure, which makes words "stick" at short intervals.)
 * - A word is due when its due time is before the end of today (local time), so a whole day's reviews
 *   can be done in one sitting. New (never reviewed) words are due immediately.
 * Only "To Learn" words are reviewed; Known and Don't Learn words are left out.
 */
import type { VocabWord } from './vocab';
import { t } from './i18n';

export const DAY_MS = 86_400_000;
export const START_EASE = 2.5;
export const MIN_EASE = 1.3;
export const LAPSE_EASE_PENALTY = 0.2;
export const MAX_INTERVAL_DAYS = 365;

export type ReviewResult = 'remembered' | 'forgot';

export interface SrsState {
  /** Ease factor (SM-2 "EF"). */
  ease: number;
  /** Current interval in days. */
  interval: number;
  /** Successful reviews in a row. */
  reps: number;
  /** Times forgotten after having been learned or reviewed. */
  lapses: number;
  /** When the word is next due (ms). */
  due: number;
  lastReviewedAt: number;
}

export const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
export const endOfDay = (t: number) => startOfDay(t) + DAY_MS - 1;
/** Local calendar day as 'YYYY-MM-DD'. */
export const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function applyReview(prev: SrsState | undefined, result: ReviewResult, now: number): SrsState {
  const s = prev ?? { ease: START_EASE, interval: 0, reps: 0, lapses: 0, due: now, lastReviewedAt: 0 };
  let { ease, interval, reps, lapses } = s;
  if (result === 'forgot') {
    if (prev) lapses += 1; // forgetting a brand-new word is not a lapse
    reps = 0;
    interval = 1;
    ease = Math.max(MIN_EASE, round2(ease - LAPSE_EASE_PENALTY));
  } else {
    reps += 1;
    interval = reps === 1 ? 1 : reps === 2 ? 6 : Math.min(MAX_INTERVAL_DAYS, Math.round(Math.max(interval, 1) * ease));
  }
  // Due at the start of the target day, so "due in 1 day" means "tomorrow", whatever the hour.
  const due = startOfDay(now + interval * DAY_MS);
  return { ease, interval, reps, lapses, due, lastReviewedAt: now };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export const isNew = (w: VocabWord) => !w.srs;
export const isDue = (w: VocabWord, now: number) => w.status === 'learning' && (!w.srs || w.srs.due <= endOfDay(now));

export interface QueueOptions {
  /** Maximum new (never reviewed) words to introduce today. */
  newPerDay: number;
  /** New words already introduced today. */
  newDoneToday: number;
}

/**
 * Today's review queue. Order:
 * 1. Due words you have reviewed before — most often forgotten first, then the most frequent in what you
 *    watch, then the longest overdue.
 * 2. New words, up to the daily limit — most frequent first (words you keep meeting), then oldest saved.
 */
export function buildQueue(words: VocabWord[], now: number, opts: QueueOptions): VocabWord[] {
  const freq = (w: VocabWord) => w.encounters + w.lookups;
  const due = words.filter((w) => isDue(w, now) && w.srs)
    .sort((a, b) => b.srs!.lapses - a.srs!.lapses || freq(b) - freq(a) || a.srs!.due - b.srs!.due);
  const room = Math.max(0, opts.newPerDay - opts.newDoneToday);
  const fresh = words.filter((w) => w.status === 'learning' && !w.srs)
    .sort((a, b) => freq(b) - freq(a) || a.addedAt - b.addedAt)
    .slice(0, room);
  return [...due, ...fresh];
}

/** "today", "tomorrow", "in 5 days", "overdue 2 days" — for the word list. */
export function describeDue(w: VocabWord, now: number): string {
  const d = t().due;
  if (w.status !== 'learning') return d.none;
  if (!w.srs) return d.new;
  const days = Math.round((startOfDay(w.srs.due) - startOfDay(now)) / DAY_MS);
  if (days < 0) return d.overdue(-days);
  if (days === 0) return d.today;
  if (days === 1) return d.tomorrow;
  return d.inDays(days);
}

/** Sort key for "due date" sorting: new words first, then by due time; non-learning words last. */
export function dueSortKey(w: VocabWord): number {
  if (w.status !== 'learning') return Number.MAX_SAFE_INTEGER;
  return w.srs ? w.srs.due : 0;
}

export function sanitizeSrs(raw: unknown): SrsState | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN);
  const s = { ease: n(r.ease), interval: n(r.interval), reps: n(r.reps), lapses: n(r.lapses), due: n(r.due), lastReviewedAt: n(r.lastReviewedAt) };
  if (Object.values(s).some(Number.isNaN)) return undefined;
  return {
    ease: Math.min(5, Math.max(MIN_EASE, s.ease)),
    interval: Math.min(MAX_INTERVAL_DAYS, Math.max(0, s.interval)),
    reps: Math.max(0, Math.floor(s.reps)),
    lapses: Math.max(0, Math.floor(s.lapses)),
    due: s.due,
    lastReviewedAt: s.lastReviewedAt,
  };
}
