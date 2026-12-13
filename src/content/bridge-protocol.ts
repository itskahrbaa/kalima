/**
 * Message protocol between the MAIN-world script (which can see YouTube's player object and
 * network calls) and the isolated content script. Both sides talk via window.postMessage.
 */
import type { CaptionTrack, PlayerData } from '../shared/types';

export const FROM_MAIN = 'kalima-main';
export const FROM_CONTENT = 'kalima-content';

export type ContentToMain =
  | { source: typeof FROM_CONTENT; type: 'getPlayerData'; reqId: number }
  | { source: typeof FROM_CONTENT; type: 'replayCaptured'; reqId: number }
  | { source: typeof FROM_CONTENT; type: 'loadCaptions'; reqId: number; track: CaptionTrack };

export type MainToContent =
  | { source: typeof FROM_MAIN; type: 'playerData'; reqId: number; data: PlayerData | null }
  | { source: typeof FROM_MAIN; type: 'timedtext'; url: string; body: string }
  | { source: typeof FROM_MAIN; type: 'ack'; reqId: number; ok: boolean };
