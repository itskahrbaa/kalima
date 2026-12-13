/** Content-script side of the MAIN-world bridge. */
import { FROM_CONTENT, FROM_MAIN, type MainToContent } from './bridge-protocol';
import type { CaptionTrack, PlayerData } from '../shared/types';

type TimedtextListener = (url: string, body: string) => void;

export class PageBridge {
  private nextId = 1;
  private pending = new Map<number, (msg: MainToContent) => void>();
  private timedtextListeners = new Set<TimedtextListener>();

  constructor() {
    window.addEventListener('message', (e: MessageEvent) => {
      if (e.source !== window) return;
      const msg = e.data as MainToContent;
      if (!msg || msg.source !== FROM_MAIN) return;
      if (msg.type === 'timedtext') {
        if (typeof msg.url === 'string' && typeof msg.body === 'string') {
          for (const l of this.timedtextListeners) l(msg.url, msg.body);
        }
        return;
      }
      const resolve = this.pending.get(msg.reqId);
      if (resolve) { this.pending.delete(msg.reqId); resolve(msg); }
    });
  }

  private request(type: string, extra: Record<string, unknown> = {}, timeoutMs = 3000): Promise<MainToContent | null> {
    const reqId = this.nextId++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.pending.delete(reqId); resolve(null); }, timeoutMs);
      this.pending.set(reqId, (m) => { clearTimeout(timer); resolve(m); });
      window.postMessage({ source: FROM_CONTENT, type, reqId, ...extra }, location.origin);
    });
  }

  async getPlayerData(): Promise<PlayerData | null> {
    const res = await this.request('getPlayerData');
    return res?.type === 'playerData' ? res.data : null;
  }

  /** Re-emits caption responses captured before this script was listening (e.g. on first load). */
  async replayCaptured(): Promise<void> {
    await this.request('replayCaptured');
  }

  async loadCaptions(track: CaptionTrack): Promise<boolean> {
    const res = await this.request('loadCaptions', { track }, 6000);
    return res?.type === 'ack' && res.ok;
  }

  onTimedtext(listener: TimedtextListener): () => void {
    this.timedtextListeners.add(listener);
    return () => this.timedtextListeners.delete(listener);
  }
}
