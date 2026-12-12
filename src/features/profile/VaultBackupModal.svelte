<script lang="ts">
  import { Capacitor } from '@capacitor/core';
  import { Copy, Download, Lock, Share2, Upload, WifiOff, X } from '@lucide/svelte';
  import { PUBLIC_SITE_URL } from '../../core/config/appMeta';
  import { exportCompactBackup, restoreCompactBackup } from '../../core/storage/BackupManager';
  import { cachePackAudio, evictPackAudio, isPackCached } from '../../core/audio/AudioCache';
  import type { StoredPack } from '../../core/storage/db';

  interface Props {
    packs: StoredPack[];
    onClose: () => void;
    onRestored: () => Promise<void>;
  }

  let { packs, onClose, onRestored }: Props = $props();

  const isNative = Capacitor.isNativePlatform();
  let backupCode = $state('');
  let restoreInput = $state('');
  let statusMsg = $state('');
  let cachingAll = $state(false);
  let allOffline = $state(false);

  $effect(() => {
    if (!isNative && packs.length > 0) {
      isPackCached(packs[0].items).then((ok) => (allOffline = ok));
    }
  });

  async function shareApp() {
    const shareUrl = `${PUBLIC_SITE_URL}/download`;
    if (navigator.share) {
      await navigator.share({ title: 'Dheh', text: 'Ku baro ku hadalka Ingiriisiga si deggan oo gaar ah:', url: shareUrl }).catch(() => {});
    } else {
      await navigator.clipboard.writeText(shareUrl).catch(() => {});
      statusMsg = 'Link-ga app-ka waa la koobiyay!';
    }
  }

  async function handleCopyCode() {
    statusMsg = '';
    const { code } = await exportCompactBackup();
    backupCode = code;
    try {
      await navigator.clipboard.writeText(code);
      statusMsg = 'Koodka horumarka waa la koobiyay.';
    } catch {
      statusMsg = 'Koodka waa diyaar — koobi oo kaydi.';
    }
  }

  async function handleDownload() {
    const { code } = await exportCompactBackup();
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hadaleng-backup.hadal';
    a.click();
    URL.revokeObjectURL(url);
    statusMsg = 'Faylka kaydka waa la soo dejiyay.';
  }

  async function handleRestore() {
    statusMsg = '';
    try {
      const count = await restoreCompactBackup(restoreInput);
      await onRestored();
      restoreInput = '';
      statusMsg = `${count} eray oo horumar ah ayaa la soo celiyay.`;
    } catch (e: any) {
      statusMsg = e?.message || 'Soo celintu way fashilantay.';
    }
  }

  async function handleFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    restoreInput = await f.text();
    await handleRestore();
  }

  async function toggleWebOffline() {
    if (packs.length === 0) return;
    if (allOffline) {
      for (const p of packs) await evictPackAudio(p.items);
      allOffline = false;
      return;
    }
    cachingAll = true;
    for (const p of packs) await cachePackAudio(p.items);
    allOffline = true;
    cachingAll = false;
  }
</script>

<div class="fixed inset-0 bg-slate-900/40 z-50 flex items-end sm:items-center justify-center p-3">
  <div class="bg-white w-full max-w-md rounded-3xl p-5 space-y-4 max-h-[85vh] overflow-y-auto shadow-xl">
    <div class="flex items-center justify-between">
      <div class="flex items-center gap-2">
        <Lock class="w-4 h-4 text-teal-700" />
        <h3 class="text-base font-extrabold text-slate-900">Kaydkaaga & Dejinta</h3>
      </div>
      <button type="button" onclick={onClose} class="p-1.5 rounded-xl bg-slate-100">
        <X class="w-4 h-4" />
      </button>
    </div>

    {#if !isNative}
      <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
        <div class="flex items-center gap-2.5">
          <WifiOff class="w-4 h-4 text-teal-700" />
          <div>
            <div class="text-xs font-bold text-slate-900">Kaydka Offline (Web/iOS)</div>
            <div class="text-[11px] text-slate-500">Codadka ku kaydi biraawsarka</div>
          </div>
        </div>
        <button
          type="button"
          disabled={cachingAll}
          onclick={toggleWebOffline}
          class="px-3 py-1.5 rounded-xl text-xs font-bold {allOffline ? 'bg-emerald-100 text-emerald-900' : 'bg-teal-600 text-white'}"
        >
          {cachingAll ? 'Sug...' : allOffline ? 'Diyaar' : 'Kaydi'}
        </button>
      </div>
    {/if}

    <div class="space-y-2.5">
      <p class="text-xs font-bold text-slate-700">Horumarkaaga ku kaydi fayl yar (&lt; 1 KB):</p>
      <div class="grid grid-cols-2 gap-2">
        <button type="button" onclick={handleCopyCode} class="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5">
          <Copy class="w-3.5 h-3.5" />
          <span>Koobi Kood</span>
        </button>
        <button type="button" onclick={handleDownload} class="py-2.5 px-3 rounded-xl bg-teal-50 text-teal-900 border border-teal-200 text-xs font-bold inline-flex items-center justify-center gap-1.5">
          <Download class="w-3.5 h-3.5" />
          <span>Soo Deji</span>
        </button>
      </div>

      {#if backupCode}
        <textarea readonly value={backupCode} rows="2" class="w-full text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-xl p-2"></textarea>
      {/if}

      <div class="flex gap-2 pt-1">
        <input type="text" bind:value={restoreInput} placeholder="Ku dhaji koodka HL1..." class="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs" />
        <button type="button" disabled={!restoreInput.trim()} onclick={handleRestore} class="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-40">
          Soo Celi
        </button>
      </div>

      <label class="inline-flex items-center gap-1.5 text-xs text-teal-700 font-bold cursor-pointer pt-1">
        <Upload class="w-3.5 h-3.5" />
        <span>Ka soo celi fayl (.hadal)</span>
        <input type="file" accept=".hadal,.txt" onchange={handleFile} class="hidden" />
      </label>

      <button type="button" onclick={shareApp} class="w-full py-2.5 px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center justify-center gap-1.5">
        <Share2 class="w-3.5 h-3.5" />
        <span>La Wadaag Asxaabta (Android & iPhone)</span>
      </button>

      {#if statusMsg}
        <p class="text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800">{statusMsg}</p>
      {/if}
    </div>
  </div>
</div>
