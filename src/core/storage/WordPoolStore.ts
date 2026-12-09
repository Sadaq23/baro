export interface PoolWord {
  id: string;
  wordEn: string;
  wordSo: string;
  category: string;
  svgAsset: string;
  soundTraps: ('P_B' | 'V_F' | 'TH')[];
  audioHash: string;
  customExample: [string, string] | null;
  exampleTemplates: { templateEn: string; fullEn: string; fullSo: string }[];
}

type RawTuple = [string, string, string, number, number, string, [string, string] | null];

interface RawBundle {
  v: number;
  cats: string[];
  catSvg: string[];
  words: RawTuple[];
}

const CAT_FRAMES: Record<string, Array<[string, string]>> = {
  work: [
    ['I have a question about {slot}.', 'Waxaan su’aal ka qabaa arrinta {slot}.'],
    ['Could you help me with {slot}?', 'Ma iga caawin kartaa {slot}?']
  ],
  clinic: [
    ['Could you check {slot} please?', 'Fadlan ma eegi kartaa {slot}?'],
    ['I need {slot} today.', 'Waxaan u baahanahay {slot} maanta.']
  ],
  errands: [
    ['Where can I find {slot}?', 'Xaggee ka heli karaa {slot}?'],
    ['Excuse me, do you have {slot}?', 'Raalli ahow, ma haysaa {slot}?']
  ],
  home: [
    ['I need to talk about {slot}.', 'Waxaan rabaa inaan ka hadlo {slot}.'],
    ['Could you check {slot}?', 'Ma hubin kartaa {slot}?']
  ],
  time: [
    ['Can we meet {slot}?', 'Ma kulmi karnaa {slot}?'],
    ['I will be ready {slot}.', 'Waxaan diyaar ahaan doonaa {slot}.']
  ],
  people: [
    ['Could I speak with {slot}?', 'Ma la hadli karaa {slot}?'],
    ['Thank you for {slot}.', 'Waad ku mahadsan tahay {slot}.']
  ],
  general: [
    ['Could you explain {slot}?', 'Ma ii sharrixi kartaa {slot}?'],
    ['I need {slot} please.', 'Waxaan u baahanahay {slot} fadlan.']
  ]
};

let cachedPool: PoolWord[] | null = null;

function decodeTraps(mask: number): ('P_B' | 'V_F' | 'TH')[] {
  const out: ('P_B' | 'V_F' | 'TH')[] = [];
  if (mask & 1) out.push('P_B');
  if (mask & 2) out.push('V_F');
  if (mask & 4) out.push('TH');
  return out;
}

export async function loadWordPool(): Promise<PoolWord[]> {
  if (cachedPool) return cachedPool;
  try {
    const res = await fetch('/data/word_pool.hdp');
    if (!res.ok) return [];
    const buf = await res.arrayBuffer();
    const DS = (globalThis as any).DecompressionStream;
    let jsonText = '';
    if (typeof DS === 'function') {
      const stream = new Blob([buf]).stream().pipeThrough(new DS('gzip'));
      jsonText = await new Response(stream).text();
    } else {
      return [];
    }

    const parsed = JSON.parse(jsonText) as RawBundle;
    cachedPool = parsed.words.map(([id, wordEn, wordSo, catIdx, mask, audioHash, customExample]) => {
      const cat = parsed.cats[catIdx] || 'general';
      const frames = CAT_FRAMES[cat] || CAT_FRAMES.general;
      const exampleTemplates = frames.map(([tEn, tSo]) => ({
        templateEn: tEn,
        fullEn: tEn.replace('{slot}', wordEn),
        fullSo: tSo.replace('{slot}', wordSo)
      }));
      return {
        id,
        wordEn,
        wordSo,
        category: cat,
        svgAsset: parsed.catSvg[catIdx] || 'svg/opt_form.svg',
        soundTraps: decodeTraps(mask),
        audioHash,
        customExample,
        exampleTemplates
      };
    });
    return cachedPool;
  } catch {
    return [];
  }
}

export function pickDailyPoolWords(pool: PoolWord[], learnedIds: Set<string>, dateKey: string, count = 3): PoolWord[] {
  if (pool.length === 0) return [];
  const unlearned = pool.filter((w) => !learnedIds.has(w.id));
  const source = unlearned.length >= count ? unlearned : pool;
  let hash = 0;
  for (let i = 0; i < dateKey.length; i++) hash = (hash * 31 + dateKey.charCodeAt(i)) >>> 0;
  const picked: PoolWord[] = [];
  for (let i = 0; i < Math.min(count, source.length); i++) {
    picked.push(source[(hash + i * 7) % source.length]);
  }
  return picked;
}
