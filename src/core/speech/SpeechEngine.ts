import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { SpeechRecognition as NativeSpeech } from '@capacitor-community/speech-recognition';

export type SpeechCapability = 'NATIVE_APP' | 'WEB_LOCAL' | 'WEB_CLOUD' | 'FALLBACK_ONLY';
export type RevealWordState = 'LOCKED' | 'UNLOCKED' | 'FLAGGED_TRAP';

export interface RevealToken {
  display: string;
  normalized: string;
  state: RevealWordState;
  trapHint?: 'P_B' | 'V_F' | 'TH';
}

const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am', "can't": 'can not', "don't": 'do not',
  "didn't": 'did not', "won't": 'will not', "it's": 'it is',
  "i'd": 'i would', "i'll": 'i will', "you're": 'you are',
  "gonna": 'going to', "wanna": 'want to', "gotta": 'got to'
};

let webCloudBlocked = false;

function normalizeWords(text: string): string[] {
  let clean = text.toLowerCase().replace(/[^a-z'\s]/g, ' ').trim();
  for (const [k, v] of Object.entries(CONTRACTIONS)) {
    clean = clean.replace(new RegExp(`\\b${k}\\b`, 'g'), v);
  }
  return clean.split(/\s+/).filter(Boolean);
}

function skeleton(word: string): string {
  return word.replace(/p/g, 'b').replace(/v/g, 'f').replace(/th/g, 'd');
}

function detectWordTrap(expected: string, heard?: string): 'P_B' | 'V_F' | 'TH' | undefined {
  if (!heard) return undefined;
  if (expected.includes('p') && heard.includes('b')) return 'P_B';
  if (expected.includes('v') && heard.includes('f')) return 'V_F';
  if (expected.includes('th') && !heard.includes('th')) return 'TH';
  return undefined;
}

export function createInitialTokens(sentence: string): RevealToken[] {
  return sentence.trim().split(/\s+/).filter(Boolean).map((display) => ({
    display,
    normalized: normalizeWords(display)[0] || display.toLowerCase(),
    state: 'LOCKED'
  }));
}

/**
 * Quran-style Recite-to-Reveal matcher:
 * Unlocks each word as the learner recites clearly, and flags Somali phonetic swaps (P/B, V/F, TH).
 */
export function matchReciteReveal(currentTokens: RevealToken[], transcriptAlternatives: string[]): {
  tokens: RevealToken[];
  scorePct: number;
} {
  let bestTokens = currentTokens;
  let bestScore = -1;

  for (const alt of transcriptAlternatives) {
    const heard = normalizeWords(alt);
    if (heard.length === 0) continue;

    let points = 0;
    const next = currentTokens.map((tok): RevealToken => {
      if (tok.state === 'UNLOCKED') {
        points += 1;
        return tok;
      }
      if (heard.includes(tok.normalized)) {
        points += 1;
        return { ...tok, state: 'UNLOCKED', trapHint: undefined };
      }
      const close = heard.find((h) => skeleton(h) === skeleton(tok.normalized));
      if (close) {
        points += 0.5;
        return {
          ...tok,
          state: 'FLAGGED_TRAP',
          trapHint: detectWordTrap(tok.normalized, close)
        };
      }
      return tok;
    });

    if (points > bestScore) {
      bestScore = points;
      bestTokens = next;
    }
  }

  const total = Math.max(1, bestTokens.length);
  const unlocked = bestTokens.filter((t) => t.state === 'UNLOCKED').length;
  const flagged = bestTokens.filter((t) => t.state === 'FLAGGED_TRAP').length;
  const scorePct = Math.round(((unlocked + flagged * 0.5) / total) * 100);
  return { tokens: bestTokens, scorePct };
}

export async function getSpeechCapability(): Promise<SpeechCapability> {
  if (typeof window === 'undefined') return 'FALLBACK_ONLY';

  if (Capacitor.isNativePlatform()) {
    try {
      const { available } = await NativeSpeech.available();
      return available ? 'NATIVE_APP' : 'FALLBACK_ONLY';
    } catch {
      return 'FALLBACK_ONLY';
    }
  }

  const w = window as unknown as Record<string, any>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) return 'FALLBACK_ONLY';

  if (typeof Ctor.available === 'function') {
    try {
      const avail = await Ctor.available({ langs: ['en-US'], processLocally: true });
      if (avail === 'available') return 'WEB_LOCAL';
    } catch {
      // Ignore
    }
  }
  if (webCloudBlocked || !navigator.onLine) return 'FALLBACK_ONLY';
  return 'WEB_CLOUD';
}

export interface LiveReciteSession {
  stop: () => Promise<void>;
}

export async function startLiveRecite(
  capability: SpeechCapability,
  onPartialMatches: (matches: string[]) => void,
  onEnded: (errorMsg?: string) => void
): Promise<LiveReciteSession> {
  if (capability === 'NATIVE_APP') {
    const perms = await NativeSpeech.checkPermissions();
    if (perms.speechRecognition !== 'granted') {
      const req = await NativeSpeech.requestPermissions();
      if (req.speechRecognition !== 'granted') {
        throw new Error('Fadlan ogolow cod-qabadka (Microphone permission).');
      }
    }

    const handles: PluginListenerHandle[] = [];
    handles.push(
      await NativeSpeech.addListener('partialResults', (data) => {
        if (data?.matches?.length) onPartialMatches(data.matches);
      })
    );
    handles.push(
      await NativeSpeech.addListener('listeningState', (data) => {
        if (data?.status === 'stopped') {
          onEnded();
        }
      })
    );

    await NativeSpeech.start({
      language: 'en-US',
      maxResults: 3,
      partialResults: true,
      popup: false
    });

    return {
      stop: async () => {
        try {
          await NativeSpeech.stop();
        } catch {
          // Ignore
        }
        await Promise.all(handles.map((h) => h.remove().catch(() => {})));
      }
    };
  }

  // Web / iOS Safari / Chrome PWA fallback
  const w = window as unknown as Record<string, any>;
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor || capability === 'FALLBACK_ONLY') {
    throw new Error('SPEECH_UNAVAILABLE');
  }

  const rec = new Ctor();
  rec.lang = 'en-US';
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  if (capability === 'WEB_LOCAL') rec.processLocally = true;

  let finished = false;
  rec.onresult = (event: any) => {
    const matches: string[] = [];
    for (let i = 0; i < event.results.length; i++) {
      const r = event.results[i];
      for (let j = 0; j < r.length; j++) {
        if (r[j]?.transcript) matches.push(r[j].transcript);
      }
    }
    if (matches.length > 0) onPartialMatches(matches);
  };

  rec.onerror = (err: any) => {
    if (finished) return;
    finished = true;
    if (err?.error === 'network' || err?.error === 'service-not-allowed') {
      webCloudBlocked = true;
      onEnded('CLOUD_BLOCKED');
    } else if (err?.error === 'not-allowed') {
      onEnded('Fadlan ogolow makarafoonka biraawsarka.');
    } else {
      onEnded();
    }
  };

  rec.onend = () => {
    if (!finished) {
      finished = true;
      onEnded();
    }
  };

  rec.start();

  return {
    stop: async () => {
      if (!finished) {
        finished = true;
        try {
          rec.stop();
        } catch {
          // Ignore
        }
      }
    }
  };
}
