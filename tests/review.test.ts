import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { sortWords } from '../src/dashboard/model';
import { DB_NAME, dbGetAll, openDb, resetDbConnection, STORES } from '../src/shared/db';
import { dailyStats, getAllReviews, getReviewsForWord, importReviews, newIntroducedToday, recordReview, summarize } from '../src/shared/reviews';
import {
  applyReview, buildQueue, DAY_MS, describeDue, isDue, MAX_INTERVAL_DAYS, MIN_EASE, sanitizeSrs, startOfDay, type SrsState,
} from '../src/shared/srs';
import { buildExport, getWord, importWords, mergeWord, parseImport, saveWord, type ReviewRecord, type VocabWord } from '../src/shared/vocab';

beforeEach(() => {
  (globalThis as any).indexedDB = new IDBFactory();
  resetDbConnection();
});

// A fixed local "now": 13 Dec 2026, 15:00.
const NOW = new Date(2026, 11, 13, 15, 0).getTime();
const at = (daysFromNow: number, hour = 12) => { const d = new Date(NOW); d.setDate(d.getDate() + daysFromNow); d.setHours(hour, 0, 0, 0); return d.getTime(); };
const mk = (id: string, over: Partial<VocabWord> = {}): VocabWord => ({
  id, word: id, translation: `ar-${id}`, status: 'learning', contexts: [], addedAt: 0, updatedAt: 0, encounters: 0, lookups: 0, lastSeenAt: null, ...over,
});
const srs = (over: Partial<SrsState>): SrsState => ({ ease: 2.5, interval: 1, reps: 1, lapses: 0, due: NOW, lastReviewedAt: NOW - DAY_MS, ...over });

describe('SM-2 scheduling', () => {
  it('new word remembered: 1 day, then 6 days, then interval × ease', () => {
    const a = applyReview(undefined, 'remembered', NOW);
    expect(a).toMatchObject({ reps: 1, interval: 1, ease: 2.5, lapses: 0, lastReviewedAt: NOW });
    expect(a.due).toBe(startOfDay(at(1))); // tomorrow, whatever the hour
    const b = applyReview(a, 'remembered', at(1));
    expect(b).toMatchObject({ reps: 2, interval: 6 });
    expect(b.due).toBe(startOfDay(at(7)));
    const c = applyReview(b, 'remembered', at(7));
    expect(c).toMatchObject({ reps: 3, interval: 15 }); // round(6 × 2.5)
    const d = applyReview(c, 'remembered', at(22));
    expect(d.interval).toBe(38); // round(15 × 2.5)
  });

  it('forgetting resets the streak, shortens to 1 day, lowers ease and counts a lapse', () => {
    const learned = srs({ reps: 3, interval: 15, ease: 2.5 });
    const f = applyReview(learned, 'forgot', NOW);
    expect(f).toMatchObject({ reps: 0, interval: 1, ease: 2.3, lapses: 1 });
    expect(f.due).toBe(startOfDay(at(1)));
    // After a lapse the word climbs again from 1 day, with the lower ease.
    const r1 = applyReview(f, 'remembered', at(1));
    const r2 = applyReview(r1, 'remembered', at(2));
    const r3 = applyReview(r2, 'remembered', at(8));
    expect([r1.interval, r2.interval, r3.interval]).toEqual([1, 6, 14]); // round(6 × 2.3)
  });

  it('forgetting a brand-new word is not a lapse', () => {
    expect(applyReview(undefined, 'forgot', NOW)).toMatchObject({ lapses: 0, reps: 0, interval: 1, ease: 2.3 });
  });

  it('ease never drops below 1.3 and intervals are capped at a year', () => {
    let s: SrsState | undefined;
    for (let i = 0; i < 20; i++) s = applyReview(s, 'forgot', NOW);
    expect(s!.ease).toBe(MIN_EASE);
    const big = applyReview(srs({ reps: 10, interval: 300, ease: 2.5 }), 'remembered', NOW);
    expect(big.interval).toBe(MAX_INTERVAL_DAYS);
  });

  it('a word is due until the end of its due day; only To Learn words are reviewed', () => {
    expect(isDue(mk('a'), NOW)).toBe(true); // new
    expect(isDue(mk('a', { srs: srs({ due: at(0, 23) }) }), NOW)).toBe(true); // later today
    expect(isDue(mk('a', { srs: srs({ due: startOfDay(at(1)) }) }), NOW)).toBe(false); // tomorrow
    expect(isDue(mk('a', { status: 'known' }), NOW)).toBe(false);
    expect(isDue(mk('a', { status: 'ignored', srs: srs({ due: at(-5) }) }), NOW)).toBe(false);
  });

  it('describes due dates for the word list', () => {
    expect(describeDue(mk('a'), NOW)).toBe('new');
    expect(describeDue(mk('a', { srs: srs({ due: at(0, 1) }) }), NOW)).toBe('today');
    expect(describeDue(mk('a', { srs: srs({ due: at(1) }) }), NOW)).toBe('tomorrow');
    expect(describeDue(mk('a', { srs: srs({ due: at(6) }) }), NOW)).toBe('in 6 days');
    expect(describeDue(mk('a', { srs: srs({ due: at(-3) }) }), NOW)).toBe('overdue 3 d');
    expect(describeDue(mk('a', { status: 'known' }), NOW)).toBe('—');
  });

  it('validates imported schedule data', () => {
    expect(sanitizeSrs({ ease: 9, interval: 9999, reps: 2.7, lapses: -1, due: 5, lastReviewedAt: 4 }))
      .toEqual({ ease: 5, interval: MAX_INTERVAL_DAYS, reps: 2, lapses: 0, due: 5, lastReviewedAt: 4 });
    expect(sanitizeSrs({ ease: 'x' })).toBeUndefined();
    expect(sanitizeSrs(null)).toBeUndefined();
  });
});

describe('review queue', () => {
  const words = [
    mk('new-rare', { addedAt: 1 }),
    mk('new-frequent', { addedAt: 2, encounters: 9 }),
    mk('new-old', { addedAt: 0 }),
    mk('due-plain', { srs: srs({ due: at(-1) }) }),
    mk('due-forgotten', { srs: srs({ due: at(0, 9), lapses: 3 }) }),
    mk('due-frequent', { encounters: 20, srs: srs({ due: at(0, 9) }) }),
    mk('later', { srs: srs({ due: at(3) }) }),
    mk('known', { status: 'known' }),
    mk('ignored', { status: 'ignored', srs: srs({ due: at(-9) }) }),
  ];

  it('puts often-forgotten, then frequent, then most overdue reviews first, then new words by frequency', () => {
    const q = buildQueue(words, NOW, { newPerDay: 20, newDoneToday: 0 }).map((w) => w.id);
    expect(q).toEqual(['due-forgotten', 'due-frequent', 'due-plain', 'new-frequent', 'new-old', 'new-rare']);
  });

  it('limits new words per day', () => {
    expect(buildQueue(words, NOW, { newPerDay: 2, newDoneToday: 0 }).filter((w) => !w.srs).map((w) => w.id)).toEqual(['new-frequent', 'new-old']);
    expect(buildQueue(words, NOW, { newPerDay: 2, newDoneToday: 2 }).filter((w) => !w.srs)).toEqual([]);
    expect(buildQueue(words, NOW, { newPerDay: 0, newDoneToday: 0 }).map((w) => w.id)).toEqual(['due-forgotten', 'due-frequent', 'due-plain']);
  });

  it('sorts the word list by due date (new first, Known / Don’t Learn last)', () => {
    expect(sortWords(words, 'due').map((w) => w.id)).toEqual([
      'new-frequent', 'new-old', 'new-rare', 'due-plain', 'due-frequent', 'due-forgotten', 'later', 'known', 'ignored', // same due time → more frequent first
    ]);
  });
});

describe('review history (IndexedDB)', () => {
  it('records an answer: schedule and history change together', async () => {
    await saveWord({ word: 'cat', translation: 'قطة', status: 'learning' }, NOW - DAY_MS);
    const w = await recordReview('cat', 'remembered', NOW);
    expect(w!.srs).toMatchObject({ reps: 1, interval: 1 });
    expect((await getWord('cat'))!.srs).toEqual(w!.srs);
    await recordReview('Cat', 'forgot', NOW + 1000);
    const h = await getReviewsForWord('cat');
    expect(h.map((r) => r.result)).toEqual(['forgot', 'remembered']); // newest first
    expect(h[0]).toMatchObject({ wordId: 'cat', interval: 1, ease: 2.3 });
  });

  it('does nothing for an unknown word', async () => {
    expect(await recordReview('ghost', 'remembered', NOW)).toBeNull();
    expect(await getAllReviews()).toEqual([]);
  });

  it('imports history without duplicating answers', async () => {
    const r: ReviewRecord[] = [{ wordId: 'cat', at: 1, result: 'remembered', interval: 1, ease: 2.5 }, { wordId: 'cat', at: 2, result: 'forgot', interval: 1, ease: 2.3 }];
    expect(await importReviews(r)).toBe(2);
    expect(await importReviews(r)).toBe(0);
    expect(await getAllReviews()).toHaveLength(2);
  });

  it('migrates a version-2 database to version 3 without touching saved words', async () => {
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of ['translations', 'secrets', 'usage', 'definitions']) db.createObjectStore(s);
        db.createObjectStore('words', { keyPath: 'id' });
      };
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction('words', 'readwrite');
        tx.objectStore('words').put(mk('kept', { translation: 'محفوظ' }));
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => reject(tx.error);
      };
    });
    const db = await openDb();
    expect(db.version).toBe(3);
    expect(db.objectStoreNames.contains('reviews')).toBe(true);
    expect((await dbGetAll<VocabWord>(STORES.words)).map((w) => w.translation)).toEqual(['محفوظ']);
    expect(await recordReview('kept', 'remembered', NOW)).not.toBeNull();
  });
});

describe('daily statistics', () => {
  const R = (day: number, result: 'remembered' | 'forgot', wordId = 'a', hour = 10): ReviewRecord =>
    ({ wordId, at: at(day, hour), result, interval: 1, ease: 2.5 });

  it('counts answers and saved words per day, oldest first', () => {
    const days = dailyStats([R(0, 'remembered'), R(0, 'forgot'), R(-1, 'remembered'), R(-30, 'forgot')], [mk('x', { addedAt: at(0) }), mk('y', { addedAt: at(-2) })], NOW, 7);
    expect(days).toHaveLength(7);
    expect(days[6]).toMatchObject({ day: '2026-12-13', remembered: 1, forgot: 1, added: 1 });
    expect(days[5]).toMatchObject({ day: '2026-12-12', remembered: 1, forgot: 0 });
    expect(days[4].added).toBe(1);
    expect(days[0].day).toBe('2026-12-07');
  });

  it('summarizes today: accuracy, streak, due counts', () => {
    const reviews = [R(0, 'remembered'), R(0, 'remembered'), R(0, 'forgot'), R(-1, 'remembered'), R(-2, 'forgot'), R(-4, 'remembered')];
    const words = [
      mk('due', { srs: srs({ due: at(0, 8) }) }),
      mk('tomorrow', { srs: srs({ due: startOfDay(at(1)) }) }),
      mk('mature', { srs: srs({ due: at(10), interval: 30 }) }),
      mk('new', { addedAt: at(0) }),
      mk('known', { status: 'known', srs: srs({ due: at(-1) }) }),
    ];
    const s = summarize(reviews, words, NOW);
    expect(s).toMatchObject({ reviewedToday: 3, rememberedToday: 2, streak: 3, dueToday: 1, dueTomorrow: 1, newWaiting: 1, addedToday: 1, mature: 1, totalReviews: 6 });
    expect(s.accuracyToday).toBeCloseTo(2 / 3);
  });

  it('keeps yesterday’s streak alive before today’s first review', () => {
    expect(summarize([R(-1, 'remembered'), R(-2, 'remembered')], [], NOW).streak).toBe(2);
    expect(summarize([R(-2, 'remembered')], [], NOW).streak).toBe(0);
    expect(summarize([], [], NOW).accuracyToday).toBeNull();
  });

  it('counts new words introduced today (their first-ever review is today)', () => {
    expect(newIntroducedToday([R(0, 'remembered', 'a'), R(0, 'forgot', 'a'), R(0, 'remembered', 'b'), R(-3, 'remembered', 'c'), R(0, 'remembered', 'c')], NOW)).toBe(2);
  });
});

describe('backup format v2', () => {
  it('round-trips words with their schedule and the review history', async () => {
    await saveWord({ word: 'cat', translation: 'قطة', status: 'learning' }, NOW - DAY_MS);
    await recordReview('cat', 'remembered', NOW);
    const file = JSON.stringify(buildExport([(await getWord('cat'))!], await getAllReviews()));
    expect(JSON.parse(file)).toMatchObject({ format: 'kalima-vocabulary', version: 2 });

    (globalThis as any).indexedDB = new IDBFactory();
    resetDbConnection();
    const { words, reviews } = parseImport(file);
    await importWords(words);
    await importReviews(reviews);
    expect((await getWord('cat'))!.srs).toMatchObject({ reps: 1, interval: 1 });
    expect(await getReviewsForWord('cat')).toHaveLength(1);
  });

  it('still imports version-1 backups and refuses files from a newer Kalima', () => {
    const v1 = JSON.stringify({ format: 'kalima-vocabulary', version: 1, words: [{ word: 'dog', translation: 'كلب', status: 'known' }] });
    expect(parseImport(v1)).toMatchObject({ words: [{ id: 'dog', status: 'known' }], reviews: [] });
    expect(() => parseImport(JSON.stringify({ format: 'kalima-vocabulary', version: 3, words: [] }))).toThrow(/newer version/);
  });

  it('merging keeps the most recently reviewed schedule', () => {
    const a = mk('w', { srs: srs({ lastReviewedAt: 100, interval: 6 }) });
    const b = mk('w', { srs: srs({ lastReviewedAt: 200, interval: 1 }), updatedAt: -1 });
    expect(mergeWord(a, b).srs!.interval).toBe(1);
    expect(mergeWord(b, mk('w')).srs!.interval).toBe(1); // a copy without progress never erases it
  });
});
