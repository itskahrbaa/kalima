/** Repository hygiene: text encoding and credentials. */
import { describe, expect, it } from 'vitest';

declare global {
  interface ImportMeta { glob(patterns: string[], options: object): Record<string, string> }
}

// Vite loads every matching file as text (no Node APIs needed). Must be written literally as import.meta.glob.
const all = import.meta.glob(
  ['../src/**/*.{ts,tsx,html,css,json}', '../scripts/*.mjs', '../tests/*.ts', '../docs/*.md', '../*.md', '../package.json', '../.gitignore'],
  { query: '?raw', import: 'default', eager: true },
);
const entries = Object.entries(all);

describe('repository hygiene', () => {
  it('has source files to check', () => expect(entries.length).toBeGreaterThan(30));

  it('every text file is valid UTF-8 without double-encoded characters', () => {
    // U+FFFD = invalid UTF-8. U+00E2 U+20AC, or U+00C3 followed by U+0080..U+00BF, is UTF-8 text that was
    // decoded as Windows-1252 and saved again (how "…" turns into three garbage characters).
    const bad = entries.filter(([, text]) => text.includes('�') || /â€|Ã[\u0080-¿]/.test(text)).map(([f]) => f);
    expect(bad).toEqual([]);
  });

  it('contains no hard-coded Google API keys', () => {
    // Real keys are "AIza" + 35 characters. The e2e test uses an obviously fake, shorter key on purpose.
    const leaks = entries.flatMap(([f, text]) => [...text.matchAll(/AIza[0-9A-Za-z_-]{35}/g)].map((m) => `${f}: ${m[0].slice(0, 8)}…`));
    expect(leaks).toEqual([]);
  });
});
