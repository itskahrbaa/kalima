/**
 * Keeps the displayed cue in step with the <video> element.
 * Uses requestAnimationFrame only while the video is playing (one binary search per frame, DOM
 * touched only when the active cue changes); pause / seek / speed changes trigger a single update.
 */
import type { Cue } from '../shared/types';

/** Index of the cue showing at time `ms`, or -1. Cues must be sorted and non-overlapping. */
export function findCueIndex(cues: Cue[], ms: number): number {
  let lo = 0, hi = cues.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= ms) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return found >= 0 && ms < cues[found].end ? found : -1;
}

/** Index of the cue showing at `ms`, or else the next cue to come; -1 after the last cue. */
export function findCurrentOrNextIndex(cues: Cue[], ms: number): number {
  let lo = 0, hi = cues.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].end <= ms) lo = mid + 1; else hi = mid;
  }
  return lo < cues.length ? lo : -1;
}

const EVENTS = ['play', 'playing', 'pause', 'seeking', 'seeked', 'ratechange', 'timeupdate', 'loadedmetadata', 'emptied'] as const;

export class SubtitleSync {
  private raf = 0;
  private current = -2;

  constructor(
    private video: HTMLVideoElement,
    private cues: Cue[],
    private onChange: (index: number, ms: number) => void,
  ) {
    for (const ev of EVENTS) video.addEventListener(ev, this.handle);
    this.update();
    if (!video.paused) this.loop();
  }

  get videoElement() { return this.video; }

  private handle = (e: Event) => {
    if (e.type === 'play' || e.type === 'playing') this.loop();
    else if (e.type === 'pause' || e.type === 'emptied') this.cancel();
    this.update();
  };

  private loop = () => {
    this.cancel();
    const tick = () => {
      this.update();
      if (!this.video.paused && !this.video.ended) this.raf = requestAnimationFrame(tick);
      else this.raf = 0;
    };
    this.raf = requestAnimationFrame(tick);
  };

  private cancel() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  get timeMs() { return this.video.currentTime * 1000; }

  update(force = false) {
    const ms = this.video.currentTime * 1000;
    const idx = findCueIndex(this.cues, ms);
    if (force || idx !== this.current) {
      this.current = idx;
      this.onChange(idx, ms);
    }
  }

  destroy() {
    this.cancel();
    for (const ev of EVENTS) this.video.removeEventListener(ev, this.handle);
  }
}
