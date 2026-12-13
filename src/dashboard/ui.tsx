/** Small pieces shared by the dashboard's views. */
import { speak } from '../shared/speech';
import { splitForHighlight } from './model';
import { t } from '../shared/i18n';

export function Highlighted({ sentence, wordId }: { sentence: string; wordId: string }) {
  return <>{splitForHighlight(sentence, wordId).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : <span key={i}>{p.text}</span>))}</>;
}

export function SpeakButton({ text, big }: { text: string; big?: boolean }) {
  return (
    <button className={`icon-btn ${big ? 'big' : ''}`} title={`${t().card.pronounce}: ${text}`} aria-label={`${t().card.pronounce}: ${text}`}
      onClick={(e) => { e.stopPropagation(); speak(text); }}>🔊</button>
  );
}

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
};
