export type WordStatus = 'MATCH' | 'PHONETIC_CLOSE' | 'MISSED';

export interface WordFeedback {
  word: string;
  status: WordStatus;
  trapHint?: 'P_B' | 'V_F' | 'TH';
}

const CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am', "can't": 'can not', "don't": 'do not',
  "didn't": 'did not', "won't": 'will not', "it's": 'it is',
  "i'd": 'i would', "i'll": 'i will', "you're": 'you are'
};

function normalize(text: string): string[] {
  let clean = text.toLowerCase().replace(/[^a-z'\s]/g, ' ').trim();
  for (const [k, v] of Object.entries(CONTRACTIONS)) {
    clean = clean.replace(new RegExp(`\\b${k}\\b`, 'g'), v);
  }
  return clean.split(/\s+/).filter(Boolean);
}

function phoneticSkeleton(w: string): string {
  return w.replace(/p/g, 'b').replace(/v/g, 'f').replace(/th/g, 'd');
}

function detectTrap(expected: string, heard?: string): 'P_B' | 'V_F' | 'TH' | undefined {
  if (!heard) return undefined;
  if (expected.includes('p') && heard.includes('b')) return 'P_B';
  if (expected.includes('v') && heard.includes('f')) return 'V_F';
  if (expected.includes('th') && !heard.includes('th')) return 'TH';
  return undefined;
}

export function evaluateSpeech(expectedSentence: string, spokenAlternatives: string[]): WordFeedback[] {
  const target = normalize(expectedSentence);
  let bestResult: WordFeedback[] = target.map((w) => ({ word: w, status: 'MISSED' }));
  let bestScore = -1;

  for (const alt of spokenAlternatives) {
    const heard = normalize(alt);
    let score = 0;
    const result: WordFeedback[] = target.map((tWord) => {
      if (heard.includes(tWord)) {
        score += 2;
        return { word: tWord, status: 'MATCH' };
      }
      const close = heard.find((hWord) => phoneticSkeleton(hWord) === phoneticSkeleton(tWord));
      if (close) {
        score += 1;
        return { word: tWord, status: 'PHONETIC_CLOSE', trapHint: detectTrap(tWord, close) };
      }
      return { word: tWord, status: 'MISSED' };
    });

    if (score > bestScore) {
      bestScore = score;
      bestResult = result;
    }
  }
  return bestResult;
}
