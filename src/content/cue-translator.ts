/**
 * Translates subtitle lines just ahead of the playhead, in batches, through the service worker.
 * Only what you actually watch is sent (and billed); seeking translates around the new position.
 * Results are kept for the video; the service worker's cache makes re-watching free.
 */
import type { Cue } from '../shared/types';
import type { TranslateResult, TranslationErrorCode, TranslationErrorInfo } from '../shared/translation-types';

export type SendTranslate = (texts: string[]) => Promise<TranslateResult>;

export const AHEAD = 12;          // lines kept translated ahead of the playhead
export const BATCH = 30;          // lines per request once a request is needed
const BEHIND = 2;
export const RETRY_MS = 20_000;   // retry delay for temporary errors
const RETRYABLE: TranslationErrorCode[] = ['quota', 'network', 'free-blocked', 'unknown'];

export class CueTranslator {
  private done = new Map<number, string>();
  private pending = new Set<number>();
  private error: TranslationErrorInfo | null = null;
  private errorAt = 0;
  private destroyed = false;

  constructor(
    private cues: Cue[],
    private send: SendTranslate,
    private onUpdate: () => void,
    private now: () => number = Date.now,
  ) {}

  get(index: number): string | undefined { return this.done.get(index); }
  isPending(index: number): boolean { return this.pending.has(index); }
  get lastError(): TranslationErrorInfo | null { return this.error; }
  get translatedCount(): number { return this.done.size; }

  /** Forget a previous error (e.g. after the API key changed) so requests resume. */
  resetError() { this.error = null; }

  /** Ensure lines around `from` (current or next cue index) are translated. */
  request(from: number) {
    if (this.destroyed || from < 0 || from >= this.cues.length) return;
    if (this.error) {
      if (!RETRYABLE.includes(this.error.code) || this.now() - this.errorAt < RETRY_MS) return;
    }
    const start = Math.max(0, from - BEHIND);
    const aheadEnd = Math.min(this.cues.length, from + AHEAD);
    const needed = (i: number) => !this.done.has(i) && !this.pending.has(i);

    let anyMissing = false;
    for (let i = start; i < aheadEnd; i++) if (needed(i)) { anyMissing = true; break; }
    if (!anyMissing) return;

    // Something near the playhead is missing: fill a whole batch so requests stay few.
    const indices: number[] = [];
    for (let i = start; i < this.cues.length && indices.length < BATCH; i++) if (needed(i)) indices.push(i);
    for (const i of indices) this.pending.add(i);

    this.send(indices.map((i) => this.cues[i].text))
      .catch((e): TranslateResult => ({ ok: false, error: { code: 'network', message: e instanceof Error ? e.message : String(e) } }))
      .then((res) => {
        for (const i of indices) this.pending.delete(i);
        if (this.destroyed) return;
        if (res.ok) {
          indices.forEach((idx, k) => { if (res.translations[k]) this.done.set(idx, res.translations[k]); });
          this.error = null;
        } else {
          this.error = res.error;
          this.errorAt = this.now();
        }
        this.onUpdate();
      });
  }

  destroy() { this.destroyed = true; }
}
