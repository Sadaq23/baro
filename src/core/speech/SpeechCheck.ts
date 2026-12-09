export type SpeechMode = 'LOCAL' | 'CLOUD' | 'UNSUPPORTED';

let cloudSttBlocked = false;

interface SpeechRecLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  processLocally?: boolean;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecLike) & { available?: (opts: any) => Promise<string> } | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, any>;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export async function detectSpeechMode(): Promise<SpeechMode> {
  if (typeof window !== 'undefined' && (window as any).Capacitor?.isNativePlatform?.()) {
    return 'UNSUPPORTED';
  }
  const Ctor = getSpeechCtor();
  if (!Ctor) return 'UNSUPPORTED';

  if (typeof Ctor.available === 'function') {
    try {
      const avail = await Ctor.available({ langs: ['en-US'], processLocally: true });
      if (avail === 'available') return 'LOCAL';
    } catch {
      // Fallback below
    }
  }
  if (cloudSttBlocked) return 'UNSUPPORTED';
  return navigator.onLine ? 'CLOUD' : 'UNSUPPORTED';
}

export function isCloudBlockedError(err: unknown): boolean {
  return err instanceof Error && err.message === 'CLOUD_STT_BLOCKED';
}

export function listenOnce(mode: SpeechMode): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const Ctor = getSpeechCtor();
    if (!Ctor || mode === 'UNSUPPORTED') {
      reject(new Error('CLOUD_STT_BLOCKED'));
      return;
    }

    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 3;
    if (mode === 'LOCAL') rec.processLocally = true;

    let settled = false;
    rec.onresult = (event: any) => {
      settled = true;
      const alts: string[] = [];
      const res = event.results?.[0];
      if (res) {
        for (let i = 0; i < res.length; i++) {
          if (res[i]?.transcript) alts.push(res[i].transcript);
        }
      }
      resolve(alts);
    };

    rec.onerror = (err: any) => {
      if (settled) return;
      settled = true;
      if (err?.error === 'network' || err?.error === 'service-not-allowed') {
        cloudSttBlocked = true;
        reject(new Error('CLOUD_STT_BLOCKED'));
      } else if (err?.error === 'not-allowed') {
        reject(new Error('Fadlan u ogolow makarafoonka biraawsarka.'));
      } else if (err?.error === 'no-speech') {
        reject(new Error('Cod lama maqlin. Ku dhowow makarafoonka oo mar kale isku day.'));
      } else {
        reject(new Error('Mar kale isku day ama isticmaal "Duub & Hubi Codka".'));
      }
    };

    rec.onend = () => {
      if (!settled) {
        settled = true;
        reject(new Error('Cod lama maqlin. Mar kale isku day.'));
      }
    };

    rec.start();
  });
}
