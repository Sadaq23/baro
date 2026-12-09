import Dexie, { type Table } from 'dexie';

export type PackLevel = 'L0_BEGINNER' | 'L1_SENTENCE' | 'L2_ROLEPLAY';
export type PackKind = 'starter_vocab' | 'sentence_frame' | 'dialogue' | 'street_speed';

export interface StarterItem {
  id: string;
  titleEn: string;
  titleSo: string;
  phraseEn: string;
  phraseSo: string;
  tipSo: string;
  svgAsset: string;
  audioEnHash?: string | null;
  audioSoHash?: string | null;
}

export interface StreetSpeedItem {
  id: string;
  streetPhrase: string;
  bookPhrase: string;
  exampleEn: string;
  exampleSo: string;
  tipSo: string;
  distractorEn: string;
  audioBookHash?: string | null;
}

export interface SlotOption {
  id: string;
  wordEn: string;
  wordSo: string;
  fullSentenceEn: string;
  fullSentenceSo: string;
  svgAsset: string;
  audioEnHash?: string | null;
  audioSoHash?: string | null;
  soundTraps?: ('P_B' | 'V_F' | 'TH')[];
}

export interface SentenceFrame {
  id: string;
  packId: string;
  templateEn: string;
  templateSo: string;
  grammarBridgeSo: string;
  sceneSvg: string;
  slots: SlotOption[];
}

export interface DialogueOption {
  id: string;
  textEn: string;
  textSo: string;
  audioEnHash?: string | null;
  soundTraps?: ('P_B' | 'V_F' | 'TH')[];
}

export interface DialogueTurn {
  id: string;
  partnerEn: string;
  partnerSo: string;
  audioEnHash?: string | null;
  options: DialogueOption[];
}

export interface DialogueScenario {
  id: string;
  packId: string;
  titleEn: string;
  titleSo: string;
  partnerName: string;
  avatarSvg: string;
  sceneSvg: string;
  turns: DialogueTurn[];
  closingEn: string;
  closingSo: string;
  closingAudioEnHash?: string | null;
}

export interface PackIndexEntry {
  packId: string;
  version: number;
  level: PackLevel;
  kind: PackKind;
  file: string;
  titleEn: string;
  titleSo: string;
  sizeKb: number;
}

export interface StoredPack {
  packId: string;
  version: number;
  level: PackLevel;
  kind: PackKind;
  titleEn: string;
  titleSo: string;
  sizeKb: number;
  items: unknown[];
}

export interface UserProgress {
  slotId: string;
  frameId: string;
  practiceCount: number;
  lastPracticedAt: number;
}

export interface ItemScore {
  slotId: string;
  packId: string;
  frameId: string;
  bestScore: number;
  lastScore: number;
  attempts: number;
  lastAttemptAt: number;
}

export interface DailyStat {
  dateKey: string; // YYYY-MM-DD
  xp: number;
  attempts: number;
}

class AppDatabase extends Dexie {
  packs!: Table<StoredPack, string>;
  progress!: Table<UserProgress, string>;
  itemScores!: Table<ItemScore, string>;
  dailyStats!: Table<DailyStat, string>;

  constructor() {
    super('somali_eng_mvp_v2');
    this.version(1).stores({
      packs: 'packId, level, kind',
      progress: 'slotId, frameId, lastPracticedAt'
    });
    this.version(2).stores({
      packs: 'packId, level, kind',
      progress: 'slotId, frameId, lastPracticedAt',
      itemScores: 'slotId, packId, lastScore, lastAttemptAt',
      dailyStats: 'dateKey'
    });
  }
}

export const db = new AppDatabase();
