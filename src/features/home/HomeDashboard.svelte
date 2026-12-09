<script lang="ts">
  import type { StoredPack } from '../../core/storage/db';
  import type { DashboardStats, RematchTarget } from '../../core/progress/StatsEngine';
  import { exportCompactBackup, restoreCompactBackup } from '../../core/storage/BackupManager';

  interface Props {
    packs: StoredPack[];
    stats: DashboardStats;
    rematches: RematchTarget[];
    onOpenPack: (pack: StoredPack, frameIdx?: number, slotIdx?: number) => void;
    onProgressRestored: () => Promise<void>;
  }

  let { packs, stats, rematches, onOpenPack, onProgressRestored }: Props = $props();

  let showBackup = $state(false);
  let backupCode = $state('');
  let restoreInput = $state('');
  let statusMsg = $state('');

  const deltaText = $derived.by(() => {
    if (stats.yesterdayXp === 0 && stats.todayXp === 0) return 'Bilow tababarkaaga maanta!';
    if (stats.yesterdayXp === 0) return 'Horumar fiican ayaad maanta samaysay!';
    const diff = stats.todayXp - stats.yesterdayXp;
    if (diff > 0) return `🔥 +${diff} XP waad ka fiican tahay shalay!`;
    if (diff === 0) return '⚡ Waxaad la siman tahay shalay — hal jumlad ku dar!';
    return `🎯 ${stats.yesterdayXp - stats.todayXp} XP ayaa kaaga dhiman rikoorkii shalay`;
  });

  async function handleGenerateBackup() {
    statusMsg = '';
    const { code } = await exportCompactBackup();
    backupCode = code;
    try {
      await navigator.clipboard.writeText(code);
      statusMsg = '✅ Koodka horumarka waa la koobiyay. Ku kaydi WhatsApp ama Notes.';
    } catch {
      statusMsg = '✅ Koodka waa diyaar — koobi oo kaydi.';
    }
  }

  async function handleDownloadFile() {
    const { code } = await exportCompactBackup();
    const blob = new Blob([code], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hadaleng-backup.hadal';
    a.click();
    URL.revokeObjectURL(url);
    statusMsg = '✅ Faylka kaydka waa la soo dejiyay.';
  }

  async function handleRestoreCode() {
    statusMsg = '';
    try {
      const count = await restoreCompactBackup(restoreInput);
      await onProgressRestored();
      restoreInput = '';
      statusMsg = `🎉 ${count} eray oo horumar ah ayaa la soo celiyay!`;
    } catch (e: any) {
      statusMsg = `❌ ${e?.message || 'Soo celintu way fashilantay.'}`;
    }
  }

  async function handleRestoreFile(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    restoreInput = await file.text();
    await handleRestoreCode();
  }
</script>

<div class="space-y-4">
  <!-- Beat Yesterday Hero Card -->
  <div class="bg-gradient-to-br from-teal-700 to-teal-900 text-white rounded-3xl p-5 shadow-sm space-y-3.5">
    <div class="flex items-center justify-between">
      <span class="text-xs font-bold px-2.5 py-1 rounded-full bg-teal-950/50 text-teal-100">
        {stats.rank.badge} Heerka: {stats.rank.titleSo}
      </span>
      <span class="text-xs font-bold text-amber-300">
        🔥 {stats.streakDays} Maalin
      </span>
    </div>

    <!-- Today vs Yesterday Duel -->
    <div class="grid grid-cols-2 gap-2.5 bg-teal-950/40 rounded-2xl p-3">
      <div>
        <p class="text-[11px] text-teal-200">Shalay (Yesterday)</p>
        <p class="text-xl font-extrabold">{stats.yesterdayXp} XP</p>
      </div>
      <div class="border-l border-teal-700/60 pl-3">
        <p class="text-[11px] text-teal-200">Maanta (Today)</p>
        <p class="text-xl font-extrabold text-amber-300">{stats.todayXp} XP</p>
      </div>
    </div>

    <p class="text-xs font-semibold text-teal-50">{deltaText}</p>

    {#if packs.length > 0}
      <button
        type="button"
        onclick={() => onOpenPack(packs[0])}
        class="w-full py-3 rounded-2xl bg-white text-teal-950 text-sm font-extrabold shadow-xs active:scale-95 transition"
      >
        ▶ Bilow Tababarka Maanta
      </button>
    {/if}
  </div>

  <!-- Daily Weak-Spot Rematch (Only appears if user has low-scoring items!) -->
  {#if rematches.length > 0}
    <div class="bg-amber-50 border border-amber-200 rounded-3xl p-4 space-y-2.5">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-extrabold text-amber-950">⚔️ La Tartan Shalay (Rematch)</h3>
        <span class="text-[11px] font-bold text-amber-800">2× XP</span>
      </div>
      <p class="text-xs text-amber-900">Jumlado aad shalay ku dhibtootay — maanta rikoorka ka jabi:</p>

      <div class="space-y-1.5">
        {#each rematches.slice(0, 3) as item}
          <button
            type="button"
            onclick={() => onOpenPack(item.pack, item.frameIndex, item.slotIndex)}
            class="w-full bg-white rounded-xl p-2.5 border border-amber-200/80 flex items-center justify-between gap-2 text-left hover:border-amber-400"
          >
            <div class="min-w-0">
              <p class="text-xs font-bold text-slate-900 truncate">{item.sentenceSo}</p>
              <p class="text-[11px] text-slate-500 truncate">Shalay: {item.lastScore}%</p>
            </div>
            <span class="text-xs font-bold text-amber-700 shrink-0">Hagaaji →</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <!-- Clean Topics List (Zero finite lesson counts exposed!) -->
  <div class="space-y-2">
    <h3 class="text-xs font-bold uppercase tracking-wide text-slate-500 px-1">
      Mowduucyada Nolosha
    </h3>

    {#each packs as pack}
      <button
        type="button"
        onclick={() => onOpenPack(pack)}
        class="w-full bg-white rounded-2xl p-3.5 border border-slate-200 flex items-center justify-between gap-3 text-left hover:border-teal-500 transition"
      >
        <div>
          <span class="text-[10px] font-bold px-2 py-0.5 rounded-full {pack.kind === 'dialogue'
            ? 'bg-purple-50 text-purple-800'
            : 'bg-teal-50 text-teal-800'}">
            {pack.kind === 'dialogue' ? '💬 Sheeko Dhab ah' : '🎙 Tababarka Hadalka'}
          </span>
          <h4 class="text-sm font-bold text-slate-900 mt-1">{pack.titleSo}</h4>
          <p class="text-xs text-slate-500">{pack.titleEn}</p>
        </div>
        <span class="text-teal-700 font-bold text-sm shrink-0">Fur →</span>
      </button>
    {/each}
  </div>

  <!-- Private Progress Backup Drawer -->
  <div class="bg-white rounded-3xl p-4 border border-slate-200 space-y-3">
    <button
      type="button"
      onclick={() => (showBackup = !showBackup)}
      class="w-full flex items-center justify-between text-left"
    >
      <div>
        <h3 class="text-sm font-bold text-slate-900">🔒 Kaydkaaga Gaarka ah</h3>
        <p class="text-xs text-slate-500">Horumarkaaga ku kaydi taleefankaaga si ammaan ah</p>
      </div>
      <span class="text-xs font-bold text-teal-700">{showBackup ? '▲' : '▼'}</span>
    </button>

    {#if showBackup}
      <div class="space-y-3 pt-2 border-t border-slate-100">
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            onclick={handleGenerateBackup}
            class="py-2.5 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold"
          >
            📋 Koobi Koodka
          </button>
          <button
            type="button"
            onclick={handleDownloadFile}
            class="py-2.5 px-3 rounded-xl bg-teal-50 text-teal-900 border border-teal-200 text-xs font-semibold"
          >
            ⬇ Soo Deji Fayl
          </button>
        </div>

        {#if backupCode}
          <textarea
            readonly
            value={backupCode}
            rows="2"
            class="w-full text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-xl p-2 text-slate-700"
          ></textarea>
        {/if}

        <div class="space-y-1.5 pt-1">
          <div class="flex gap-2">
            <input
              type="text"
              bind:value={restoreInput}
              placeholder="Ku dhaji koodkaaga kaydka..."
              class="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
            />
            <button
              type="button"
              disabled={!restoreInput.trim()}
              onclick={handleRestoreCode}
              class="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold disabled:opacity-40"
            >
              Soo Celi
            </button>
          </div>

          <label class="block text-[11px] text-teal-700 font-semibold cursor-pointer underline pt-1">
            📂 Ka soo celi fayl taleefankaaga ku jira
            <input type="file" accept=".hadal,.txt" onchange={handleRestoreFile} class="hidden" />
          </label>
        </div>

        {#if statusMsg}
          <p class="text-xs bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-800">{statusMsg}</p>
        {/if}
      </div>
    {/if}
  </div>
</div>
