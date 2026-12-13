/**
 * Pronunciation with the browser's built-in speech synthesis (Web Speech API): works offline,
 * nothing is sent anywhere by Kalima. Prefers a US English voice.
 */
let voice: SpeechSynthesisVoice | null = null;

function pickVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang === 'en-US' && /Google|Natural|Microsoft/i.test(v.name))
    ?? voices.find((v) => v.lang === 'en-US')
    ?? voices.find((v) => v.lang.startsWith('en'))
    ?? null;
}

export function speak(text: string, rate = 0.9) {
  if (typeof speechSynthesis === 'undefined') return;
  voice ??= pickVoice();
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  if (voice) u.voice = voice;
  u.rate = rate;
  speechSynthesis.speak(u);
}

if (typeof speechSynthesis !== 'undefined') {
  speechSynthesis.addEventListener?.('voiceschanged', () => { voice = pickVoice(); });
}
