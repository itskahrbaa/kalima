/** Interface language: Arabic and English must offer exactly the same texts. */
import { afterEach, describe, expect, it } from 'vitest';
import { getLang, posLabel, setLang, t, type Strings } from '../src/shared/i18n';
import { DEFAULT_SETTINGS, sanitizeSettings } from '../src/shared/settings';
import { describeDue } from '../src/shared/srs';
import { statusLabel } from '../src/shared/vocab';

afterEach(() => setLang('en'));

/** Every leaf: strings, string arrays, and functions called with sample arguments. */
function leaves(o: unknown, path = ''): [string, string][] {
  if (typeof o === 'string') return [[path, o]];
  if (typeof o === 'function') return [[path, String((o as (...a: unknown[]) => unknown)(3, 2, 1, 0))]];
  if (Array.isArray(o)) return o.flatMap((x, i) => leaves(x, `${path}[${i}]`));
  return Object.entries(o as object).flatMap(([k, v]) => leaves(v, path ? `${path}.${k}` : k));
}
const dict = (l: 'ar' | 'en'): Strings => { setLang(l); return t(); };

describe('interface language', () => {
  it('Arabic is the default for new installs and unknown values', () => {
    expect(DEFAULT_SETTINGS.uiLanguage).toBe('ar');
    expect(sanitizeSettings({}).uiLanguage).toBe('ar');
    expect(sanitizeSettings({ uiLanguage: 'fr' }).uiLanguage).toBe('ar');
    expect(sanitizeSettings({ uiLanguage: 'en' }).uiLanguage).toBe('en');
  });

  it('Arabic and English have the same texts, none empty', () => {
    const en = leaves(dict('en')).filter(([k]) => !k.startsWith('pos.'));
    const ar = leaves(dict('ar')).filter(([k]) => !k.startsWith('pos.'));
    expect(ar.map(([k]) => k)).toEqual(en.map(([k]) => k));
    for (const [k, v] of ar) expect(v.trim(), k).not.toBe('');
  });

  it('Arabic texts are Arabic (apart from names, keys and addresses)', () => {
    const notArabic = leaves(dict('ar')).filter(([k, v]) => !/[؀-ۿ]/.test(v)
      && !['language.en', 'due.none', 'options.cloudCard', 'card.save', 'times', 'review.spaceKey'].includes(k)
      && !/^[\d\s.·/×()%-]*$/.test(v) && !k.startsWith('pos.'));
    expect(notArabic).toEqual([]);
  });

  it('switching languages changes labels everywhere', () => {
    setLang('ar');
    expect(getLang()).toBe('ar');
    expect(statusLabel('learning')).toBe('للتعلّم');
    expect(describeDue({ id: 'a', word: 'a', translation: '', status: 'learning', contexts: [], addedAt: 0, updatedAt: 0, encounters: 0, lookups: 0, lastSeenAt: null }, 0)).toBe('جديدة');
    expect(posLabel('Noun')).toBe('اسم');
    setLang('en');
    expect(statusLabel('learning')).toBe('To Learn');
    expect(posLabel('noun')).toBe('noun');
  });

  it('counts Arabic nouns correctly', () => {
    setLang('ar');
    const w = t().words;
    expect([w(1), w(2), w(3), w(10), w(11), w(100), w(103)]).toEqual(['كلمة واحدة', 'كلمتان', '3 كلمات', '10 كلمات', '11 كلمة', '100 كلمة', '103 كلمات']);
    expect(t().due.inDays(5)).toBe('بعد 5 أيام');
  });
});

describe('status colors', () => {
  it('are on by default with a distinct color per status, and invalid colors fall back', () => {
    const s = sanitizeSettings({});
    expect(s.statusColors).toBe(true);
    expect(new Set([s.learningColor, s.knownColor, s.ignoredColor, s.enColor]).size).toBe(4);
    const bad = sanitizeSettings({ learningColor: 'red', knownColor: '#12345', ignoredColor: 'url(x)', statusColors: 'yes' });
    expect([bad.learningColor, bad.knownColor, bad.ignoredColor]).toEqual([DEFAULT_SETTINGS.learningColor, DEFAULT_SETTINGS.knownColor, DEFAULT_SETTINGS.ignoredColor]);
    expect(bad.statusColors).toBe(true);
    expect(sanitizeSettings({ statusColors: false, knownColor: '#4ADE80' })).toMatchObject({ statusColors: false, knownColor: '#4ADE80' });
  });
});
