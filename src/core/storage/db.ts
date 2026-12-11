import Dexie, { type Table } from 'dexie';

export type PackLevel = 'L0_BEGINNER' | 'L1_SENTENCE' | 'L2_ROLEPLAY';
export type PackKind = 'starter_vocab' | 'sentence_frame' | 'dialogue' | 'street_speed';
export type SoundTrap = 'P_B' | 'V_F' | 'TH';

export interface SlotOption {
  id: string;
  wordEn: string;
  wordSo: string;
  fullSentenceEn: string;
  fullSentenceSo: string;
  svgAsset: string;
  audioEnHash?: string | null;
  audioSoHash?: string | null;
  soundTraps?: SoundTrap[];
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
  soundTraps?: SoundTrap[];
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

export interface StoredWordRow {
  id: string;
  wordEn: string;
  wordEnLower: string;
  wordSo: string;
  wordSoLower: string;
  category: string;
  svgAsset: string;
  trapMask: number;
  audioHash: string;
  customExample: [string, string] | null;
}

export interface VoiceVaultClip {
  id: string;        // 'week1_baseline' | 'latest_sample'
  phraseEn: string;
  mimeType: string;
  audioBlob: Blob;
  recordedAt: number;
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
  dateKey: string;
  xp: number;
  attempts: number;
}

export interface MetaEntry {
  key: string;
  value: string;
}

class AppDatabase extends Dexie {
  packs!: Table<StoredPack, string>;
  progress!: Table<UserProgress, string>;
  itemScores!: Table<ItemScore, string>;
  dailyStats!: Table<DailyStat, string>;
  wordPool!: Table<StoredWordRow, string>;
  voiceVault!: Table<VoiceVaultClip, string>;
  meta!: Table<MetaEntry, string>;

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
    this.version(3).stores({
      packs: 'packId, level, kind',
      progress: 'slotId, frameId, lastPracticedAt',
      itemScores: 'slotId, packId, lastScore, lastAttemptAt',
      dailyStats: 'dateKey',
      wordPool: 'id, wordEnLower, wordSoLower, category',
      voiceVault: 'id, recordedAt',
      meta: 'key'
    });
  }
}

export const db = new AppDatabase();
