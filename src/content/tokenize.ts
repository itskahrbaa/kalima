/** Splits an English subtitle into clickable words and the text between them. */

export interface Token {
  text: string;
  /** Lower-cased lookup form for words (curly apostrophes normalized); null for spaces/punctuation. */
  word: string | null;
}

// Letters with optional internal apostrophes: don't, it's, rock'n'roll. Numbers are not words.
const WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)*/g;

export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD_RE)) {
    const i = m.index ?? 0;
    if (i > last) tokens.push({ text: text.slice(last, i), word: null });
    tokens.push({ text: m[0], word: normalizeWord(m[0]) });
    last = i + m[0].length;
  }
  if (last < text.length) tokens.push({ text: text.slice(last), word: null });
  return tokens;
}

export function normalizeWord(w: string): string {
  return w.replace(/’/g, "'").toLowerCase();
}
