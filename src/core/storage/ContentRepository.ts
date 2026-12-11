import { db, type PackIndexEntry, type StoredPack, type StoredWordRow } from './db';
import { cleanSearchInput } from '../security/sanitize';

type RawTuple = [string, string, string, number, number, string, [string, string] | null];

interface RawPoolBundle {
  v: number;
  cats: string[];
  catSvg: string[];
  words: RawTuple[];
}

export async function syncPackCatalog(): Promise<StoredPack[]> {
  try {
    const idxRes = await fetch('/data/packs_index.json');
    if (idxRes.ok) {
      const idx = (await idxRes.json()) as Record<string, PackIndexEntry>;
      for (const entry of Object.values(idx)) {
        const existing = await db.packs.get(entry.packId);
        if (!existing || existing.version < entry.version) {
          const res = await fetch(`/data/${entry.file}`);
          if (!res.ok) continue;
          const raw = await res.json();
          const items = raw.frames?.length
            ? raw.frames
            : raw.dialogues?.length
            ? raw.dialogues
            : raw.starters?.length
            ? raw.starters
            : raw.streets || raw.items || [];
          await db.packs.put({
            packId: raw.packId,
            version: raw.version,
            level: raw.level || entry.level || 'L1_SENTENCE',
            kind: raw.kind || entry.kind || 'sentence_frame',
            titleEn: raw.titleEn,
            titleSo: raw.titleSo,
            sizeKb: entry.sizeKb || 100,
            items
          });
        }
      }
    }
  } catch {
    // Offline fallback uses IndexedDB cache
  }

  return (await db.packs.toArray()).sort((a, b) =>
    a.packId.slice(-2).localeCompare(b.packId.slice(-2))
  );
}

/**
 * Unpacks word_pool.hdp into IndexedDB ONCE (never re-decompresses on subsequent boots).
 */
export async function ensureWordPoolIndexed(): Promise<number> {
  try {
    const existingCount = await db.wordPool.count();
    const cachedMeta = await db.meta.get('word_pool_ready');
    if (existingCount > 0 && cachedMeta?.value === 'v1') {
      return existingCount;
    }

    const res = await fetch('/data/word_pool.hdp');
    if (!res.ok) return existingCount;

    const buf = await res.arrayBuffer();
    const DS = (globalThis as any).DecompressionStream;
    if (typeof DS !== 'function') return existingCount;

    const stream = new Blob([buf]).stream().pipeThrough(new DS('gzip'));
    const text = await new Response(stream).text();
    const parsed = JSON.parse(text) as RawPoolBundle;

    const rows: StoredWordRow[] = parsed.words.map(([id, wordEn, wordSo, catIdx, mask, audioHash, customExample]) => ({
      id,
      wordEn,
      wordEnLower: wordEn.toLowerCase(),
      wordSo,
      wordSoLower: wordSo.toLowerCase(),
      category: parsed.cats[catIdx] || 'general',
      svgAsset: parsed.catSvg[catIdx] || 'svg/opt_form.svg',
      trapMask: mask,
      audioHash,
      customExample
    }));

    await db.transaction('rw', db.wordPool, db.meta, async () => {
      await db.wordPool.clear();
      await db.wordPool.bulkPut(rows);
      await db.meta.put({ key: 'word_pool_ready', value: 'v1' });
    });

    return rows.length;
  } catch {
    return await db.wordPool.count();
  }
}

export async function queryWordPool(rawQuery: string, trapFilter: 'ALL' | 'P_B' | 'V_F' | 'TH', limit = 25): Promise<StoredWordRow[]> {
  const q = cleanSearchInput(rawQuery).toLowerCase();
  const maskBit = trapFilter === 'P_B' ? 1 : trapFilter === 'V_F' ? 2 : trapFilter === 'TH' ? 4 : 0;

  if (!q && maskBit === 0) {
    return await db.wordPool.limit(limit).toArray();
  }

  return await db.wordPool
    .filter((row) => {
      if (maskBit > 0 && (row.trapMask & maskBit) === 0) return false;
      if (!q) return true;
      return row.wordEnLower.includes(q) || row.wordSoLower.includes(q) || row.category.includes(q);
    })
    .limit(limit)
    .toArray();
}
