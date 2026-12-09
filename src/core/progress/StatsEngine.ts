import { db, type SentenceFrame, type StoredPack } from '../storage/db';

export interface RankInfo {
  titleSo: string;
  badge: string;
  nextXp: number;
}

export interface DashboardStats {
  todayXp: number;
  yesterdayXp: number;
  totalXp: number;
  streakDays: number;
  rank: RankInfo;
}

export interface RematchTarget {
  pack: StoredPack;
  frameIndex: number;
  slotIndex: number;
  sentenceEn: string;
  sentenceSo: string;
  lastScore: number;
}

export function getDateKey(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getRank(totalXp: number): RankInfo {
  if (totalXp >= 700) return { titleSo: 'Kalsooni Buuxda', badge: '🏆', nextXp: 1500 };
  if (totalXp >= 300) return { titleSo: 'Dhiirran', badge: '⚡', nextXp: 700 };
  if (totalXp >= 100) return { titleSo: 'Hadal-Yaqaan', badge: '🗣️', nextXp: 300 };
  return { titleSo: 'Bilaabe', badge: '🌱', nextXp: 100 };
}

export async function recordAttempt(
  slotId: string,
  packId: string,
  frameId: string,
  scorePct: number,
  wasHiddenRecall: boolean,
  passed = true
): Promise<{ earnedXp: number; isNewBest: boolean }> {
  const base = Math.max(5, Math.round(scorePct / 5));
  const earnedXp = passed ? (wasHiddenRecall ? base * 2 : base) : 0;
  const today = getDateKey(0);

  let isNewBest = false;

  await db.transaction('rw', db.progress, db.itemScores, db.dailyStats, async () => {
    const prevProg = await db.progress.get(slotId);
    await db.progress.put({
      slotId,
      frameId,
      practiceCount: (prevProg?.practiceCount ?? 0) + 1,
      lastPracticedAt: Date.now()
    });

    const prevScore = await db.itemScores.get(slotId);
    isNewBest = !prevScore || scorePct > prevScore.bestScore;
    await db.itemScores.put({
      slotId,
      packId,
      frameId,
      bestScore: Math.max(prevScore?.bestScore ?? 0, scorePct),
      lastScore: scorePct,
      attempts: (prevScore?.attempts ?? 0) + 1,
      lastAttemptAt: Date.now()
    });

    const prevDay = await db.dailyStats.get(today);
    await db.dailyStats.put({
      dateKey: today,
      xp: (prevDay?.xp ?? 0) + earnedXp,
      attempts: (prevDay?.attempts ?? 0) + 1
    });
  });

  return { earnedXp, isNewBest };
}

export async function loadDashboardStats(): Promise<DashboardStats> {
  const allDays = await db.dailyStats.toArray();
  const map = new Map(allDays.map((d) => [d.dateKey, d.xp]));

  const todayKey = getDateKey(0);
  const yesterdayKey = getDateKey(-1);
  const todayXp = map.get(todayKey) ?? 0;
  const yesterdayXp = map.get(yesterdayKey) ?? 0;
  const totalXp = allDays.reduce((sum, d) => sum + d.xp, 0);

  // Streak calculation (includes today, or yesterday if today hasn't started yet)
  let streakDays = 0;
  let offset = todayXp > 0 ? 0 : -1;
  while (true) {
    const xp = map.get(getDateKey(offset)) ?? 0;
    if (xp > 0) {
      streakDays += 1;
      offset -= 1;
    } else {
      break;
    }
  }

  return {
    todayXp,
    yesterdayXp,
    totalXp,
    streakDays,
    rank: getRank(totalXp)
  };
}

export async function findRematchTargets(packs: StoredPack[]): Promise<RematchTarget[]> {
  const scores = await db.itemScores.where('lastScore').below(85).toArray();
  if (scores.length === 0) return [];

  const scoreMap = new Map(scores.map((s) => [s.slotId, s.lastScore]));
  const targets: RematchTarget[] = [];

  for (const pack of packs) {
    if (pack.kind !== 'sentence_frame') continue;
    const frames = pack.items as SentenceFrame[];
    for (let fi = 0; fi < frames.length; fi++) {
      const frm = frames[fi];
      for (let si = 0; si < frm.slots.length; si++) {
        const sl = frm.slots[si];
        const sc = scoreMap.get(sl.id);
        if (sc !== undefined) {
          targets.push({
            pack,
            frameIndex: fi,
            slotIndex: si,
            sentenceEn: sl.fullSentenceEn,
            sentenceSo: sl.fullSentenceSo,
            lastScore: sc
          });
        }
      }
    }
  }
  return targets.sort((a, b) => a.lastScore - b.lastScore).slice(0, 5);
}
