import { db, type VoiceVaultClip } from '../storage/db';

export async function saveVoiceVaultSample(
  phraseEn: string,
  blob: Blob,
  mimeType: string
): Promise<void> {
  if (!blob || blob.size < 500) return;
  const cleanPhrase = phraseEn.replace(/[<>]/g, '').trim().slice(0, 140);
  if (!cleanPhrase) return;

  const baseline = await db.voiceVault.get('week1_baseline');
  if (!baseline) {
    await db.voiceVault.put({
      id: 'week1_baseline',
      phraseEn: cleanPhrase,
      mimeType,
      audioBlob: blob,
      recordedAt: Date.now()
    });
    return;
  }

  // Only update latest_sample if at least 1 minute after baseline
  if (Date.now() - baseline.recordedAt > 60000) {
    await db.voiceVault.put({
      id: 'latest_sample',
      phraseEn: cleanPhrase,
      mimeType,
      audioBlob: blob,
      recordedAt: Date.now()
    });
  }
}

export async function getVoiceVaultComparison(): Promise<{
  baseline: VoiceVaultClip | null;
  latest: VoiceVaultClip | null;
}> {
  const [baseline, latest] = await Promise.all([
    db.voiceVault.get('week1_baseline'),
    db.voiceVault.get('latest_sample')
  ]);
  return { baseline: baseline ?? null, latest: latest ?? null };
}
