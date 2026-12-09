import { db, type UserProgress } from './db';

type CompactRow = [string, string, number, number]; // [slotId, frameId, count, minutesEpoch]

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function exportCompactBackup(): Promise<{ code: string; bytesSize: number }> {
  const rows = await db.progress.toArray();
  const compact: CompactRow[] = rows.map((r) => [
    r.slotId,
    r.frameId,
    r.practiceCount,
    Math.floor(r.lastPracticedAt / 60000)
  ]);
  const json = JSON.stringify({ v: 1, r: compact });
  const rawBytes = new TextEncoder().encode(json);

  const CS = (globalThis as any).CompressionStream;
  if (typeof CS === 'function') {
    const stream = new Blob([rawBytes]).stream().pipeThrough(new CS('gzip'));
    const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
    const code = `HL1.${toBase64Url(compressed)}`;
    return { code, bytesSize: code.length };
  }
  const code = `HL0.${toBase64Url(rawBytes)}`;
  return { code, bytesSize: code.length };
}

export async function restoreCompactBackup(code: string): Promise<number> {
  const clean = code.trim();
  let jsonStr = '';

  if (clean.startsWith('HL1.')) {
    const bytes = fromBase64Url(clean.slice(4));
    const DS = (globalThis as any).DecompressionStream;
    if (typeof DS !== 'function') throw new Error('Browser-kan ma taageerayo gzip furista.');
    const stream = new Blob([new Uint8Array(bytes)]).stream().pipeThrough(new DS('gzip'));
    jsonStr = await new Response(stream).text();
  } else if (clean.startsWith('HL0.')) {
    const bytes = fromBase64Url(clean.slice(4));
    jsonStr = new TextDecoder().decode(bytes);
  } else {
    throw new Error('Koodka ama faylka kaydku waa khaldan yahay.');
  }

  const parsed = JSON.parse(jsonStr) as { v: number; r: CompactRow[] };
  if (!parsed || !Array.isArray(parsed.r)) throw new Error('Qaabka faylku ma saxna.');

  let restored = 0;
  await db.transaction('rw', db.progress, async () => {
    for (const [slotId, frameId, practiceCount, minEpoch] of parsed.r) {
      const existing = await db.progress.get(slotId);
      const merged: UserProgress = {
        slotId,
        frameId,
        practiceCount: Math.max(existing?.practiceCount ?? 0, practiceCount),
        lastPracticedAt: Math.max(existing?.lastPracticedAt ?? 0, minEpoch * 60000)
      };
      await db.progress.put(merged);
      restored += 1;
    }
  });
  return restored;
}
