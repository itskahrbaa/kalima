/**
 * Runs in YouTube's own JavaScript world (manifest "world": "MAIN") at document_start.
 *
 * Why: YouTube now attaches a proof-of-origin token to its caption ("timedtext") requests, so
 * re-fetching a caption URL ourselves often returns an empty body. Instead we observe the
 * responses the player itself receives, and read the caption track list from the player object.
 * This script only reads caption data; it sends nothing anywhere except to our content script.
 */
import { FROM_CONTENT, FROM_MAIN, type ContentToMain, type MainToContent } from './bridge-protocol';
import type { CaptionTrack, PlayerData } from '../shared/types';

declare global {
  interface Window { __kalimaMainInstalled?: boolean; __kalimaDebug?: string[] }
}

interface YtPlayer extends HTMLElement {
  getPlayerResponse?: () => any;
  loadModule?: (m: string) => void;
  getOption?: (module: string, option: string) => any;
  setOption?: (module: string, option: string, value: unknown) => void;
}

(() => {
  if (window.__kalimaMainInstalled) return;
  window.__kalimaMainInstalled = true;

  // Small ring buffer of diagnostic notes, readable in DevTools as window.__kalimaDebug.
  const debugLog: string[] = (window.__kalimaDebug = []);
  const debug = (note: string) => { debugLog.push(`${Math.round(performance.now())}ms ${note}`); if (debugLog.length > 60) debugLog.shift(); };

  const MAX_CAPTURED = 8;
  const captured: { url: string; body: string }[] = [];

  type Unsourced<T> = T extends unknown ? Omit<T, 'source'> : never;
  const post = (msg: Unsourced<MainToContent>) =>
    window.postMessage({ source: FROM_MAIN, ...msg }, location.origin);

  const isTimedtext = (url: string) => url.includes('/api/timedtext');
  const absolute = (url: string) => { try { return new URL(url, location.href).href; } catch { return url; } };

  function record(url: string, body: string) {
    debug(`timedtext response ${body.length} chars: ${url.slice(0, 160)}`);
    if (!body || body.length < 10) return;
    const abs = absolute(url);
    const existing = captured.findIndex((c) => c.url === abs);
    if (existing >= 0) captured.splice(existing, 1);
    captured.push({ url: abs, body });
    if (captured.length > MAX_CAPTURED) captured.shift();
    post({ type: 'timedtext', url: abs, body });
  }

  // --- Observe fetch() ---
  const origFetch = window.fetch;
  window.fetch = function (this: unknown, ...args: Parameters<typeof fetch>) {
    const p = origFetch.apply(window, args);
    try {
      const input = args[0];
      const url = typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (isTimedtext(url)) {
        p.then((res) => { if (res.ok) res.clone().text().then((b) => record(url, b), () => {}); }, () => {});
      }
    } catch { /* never break the page */ }
    return p;
  } as typeof fetch;

  // --- Observe XMLHttpRequest (the player has used both over time) ---
  const urls = new WeakMap<XMLHttpRequest, string>();
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, ...args: any[]) {
    try { urls.set(this, String(args[1])); } catch { /* ignore */ }
    return (origOpen as any).apply(this, args);
  } as typeof XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    const url = urls.get(this);
    if (url && isTimedtext(url)) {
      this.addEventListener('load', () => {
        try {
          if (this.status !== 200) return;
          const rt = this.responseType;
          const text = rt === '' || rt === 'text' ? this.responseText
            : rt === 'json' ? JSON.stringify(this.response)
            : typeof this.response === 'string' ? this.response : '';
          record(url, text);
        } catch { /* ignore */ }
      });
    }
    return origSend.call(this, body);
  };

  // --- Player access ---
  const getPlayer = () => document.getElementById('movie_player') as YtPlayer | null;

  function readPlayerData(): PlayerData | null {
    const player = getPlayer();
    let pr: any = null;
    try { pr = player?.getPlayerResponse?.() ?? null; } catch { /* ignore */ }
    if (!pr) pr = (window as any).ytInitialPlayerResponse ?? null;
    if (!pr?.videoDetails?.videoId) return null;
    const raw: any[] = pr.captions?.playerCaptionsTracklistRenderer?.captionTracks ?? [];
    const tracks: CaptionTrack[] = raw
      .filter((t) => t && typeof t.baseUrl === 'string')
      .map((t) => ({
        baseUrl: absolute(t.baseUrl),
        languageCode: String(t.languageCode ?? ''),
        kind: t.kind ? String(t.kind) : undefined,
        name: t.name?.simpleText ?? (t.name?.runs ?? []).map((r: any) => r.text).join('') ?? t.languageCode,
        vssId: t.vssId,
      }));
    return {
      videoId: String(pr.videoDetails.videoId),
      title: String(pr.videoDetails.title ?? ''),
      tracks,
      live: pr.videoDetails.isLive === true,
      upcoming: pr.videoDetails.isUpcoming === true,
    };
  }

  /**
   * Asks the player to load the given caption track, which makes it fetch the captions (with its
   * own token) so the observers above can capture them. YouTube's caption box is hidden by the
   * content script's CSS while Kalima is active. If captions were off before, they are switched
   * off again once the data has arrived.
   */
  async function loadCaptions(track: CaptionTrack): Promise<boolean> {
    const player = getPlayer();
    if (!player?.setOption) return false;
    let previous: any = null;
    try { previous = player.getOption?.('captions', 'track') ?? null; } catch { /* ignore */ }
    const wasOff = !previous || !previous.languageCode;
    debug(`loadCaptions ${track.languageCode}/${track.kind ?? 'manual'}; previous=${JSON.stringify(previous)}`);
    try { player.loadModule?.('captions'); } catch { /* ignore */ }

    for (let attempt = 0; attempt < 15; attempt++) {
      let list: any[] = [];
      try { list = player.getOption?.('captions', 'tracklist') ?? []; } catch { /* ignore */ }
      const match = list.find((t) => t.languageCode === track.languageCode && (t.kind ?? '') === (track.kind ?? ''))
        ?? list.find((t) => t.languageCode === track.languageCode);
      if (match) {
        debug(`setting track after ${attempt} tries (tracklist ${list.length})`);
        try { player.setOption('captions', 'track', match); } catch (e) { debug(`setOption failed: ${e}`); return false; }
        if (wasOff) restoreWhenCaptured(player);
        return true;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    debug('no matching track in the player tracklist');
    return false;
  }

  function restoreWhenCaptured(player: YtPlayer) {
    const before = captured.length ? captured[captured.length - 1] : null;
    let tries = 0;
    const timer = setInterval(() => {
      tries++;
      const last = captured.length ? captured[captured.length - 1] : null;
      if ((last && last !== before) || tries > 50) {
        clearInterval(timer);
        try { player.setOption?.('captions', 'track', {}); } catch { /* ignore */ }
      }
    }, 200);
  }

  window.addEventListener('message', (e: MessageEvent) => {
    if (e.source !== window) return;
    const msg = e.data as ContentToMain;
    if (!msg || msg.source !== FROM_CONTENT) return;
    switch (msg.type) {
      case 'getPlayerData':
        post({ type: 'playerData', reqId: msg.reqId, data: readPlayerData() });
        break;
      case 'replayCaptured':
        for (const c of captured) post({ type: 'timedtext', url: c.url, body: c.body });
        post({ type: 'ack', reqId: msg.reqId, ok: true });
        break;
      case 'loadCaptions':
        loadCaptions(msg.track).then((ok) => post({ type: 'ack', reqId: msg.reqId, ok }));
        break;
    }
  });
})();
