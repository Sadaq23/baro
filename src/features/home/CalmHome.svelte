<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    Award,
    ChevronRight,
    Flame,
    Headphones,
    Layers,
    Play,
    Sparkles,
    Swords,
    X
  } from '@lucide/svelte';
  import type { StoredPack, StoredWordRow, VoiceVaultClip } from '../../core/storage/db';
  import type { DashboardStats, RematchTarget } from '../../core/progress/StatsEngine';
  import { getVoiceVaultComparison } from '../../core/audio/VoiceVault';
  import { audioEngine } from '../../core/audio/AudioEngine';

  interface Props {
    packs: StoredPack[];
    stats: DashboardStats;
    rematches: RematchTarget[];
    dailyWords: StoredWordRow[];
    onboardingGoal: string | null;
    onPickGoal: (packId: string) => Promise<void>;
    onStartToday: () => void;
    onOpenPack: (pack: StoredPack, frameIdx?: number, slotIdx?: number) => void;
    onOpenWord: (word: StoredWordRow) => void;
  }

  let {
    packs,
    stats,
    rematches,
    dailyWords,
    onboardingGoal,
    onPickGoal,
    onStartToday,
    onOpenPack,
    onOpenWord
  }: Props = $props();

  let showLibrary = $state(false);
  let baselineClip = $state<VoiceVaultClip | null>(null);
  let latestClip = $state<VoiceVaultClip | null>(null);
  let vaultBlobUrls: string[] = [];

  $effect(() => {
    getVoiceVaultComparison().then(({ baseline, latest }) => {
      baselineClip = baseline;
      latestClip = latest;
    });
  });

  onDestroy(() => {
    for (const u of vaultBlobUrls) URL.revokeObjectURL(u);
    vaultBlobUrls = [];
  });

  async function playVaultClip(clip: VoiceVaultClip | null) {
    if (!clip) return;
    const url = URL.createObjectURL(clip.audioBlob);
    vaultBlobUrls.push(url);
    await audioEngine.playUrl(url, 1.0).catch(() => {});
  }

  const deltaText = $derived.by(() => {
    if (stats.yesterdayXp === 0 && stats.todayXp === 0) return 'Maanta bilow tababarkaaga 5-ta daqiiqo';
    if (stats.yesterdayXp === 0) return 'Horumar fiican ayaad maanta samaysay!';
    const diff = stats.todayXp - stats.yesterdayXp;
    if (diff > 0) return `+${diff} XP waad ka fiican tahay shalay!`;
    if (diff === 0) return 'Waxaad la siman tahay shalay — hal imtixaan ku dar!';
    return `${stats.yesterdayXp - stats.todayXp} XP ayaa kaaga dhiman rikoorkii shalay`;
  });

  const GOALS = [
    { packId: 'pack_starter_00', title: 'Bilowga (Zero English)', sub: 'Ka bilow erayada & codadka aasaasiga ah' },
    { packId: 'pack_work_02', title: 'Shaqada & Wareysiga', sub: 'Diyaargarowga shaqada & maamulaha' },
    { packId: 'pack_clinic_03', title: 'Isbitaalka & Caafimaadka', sub: 'La hadalka takhtarka & farmashiyaha' },
    { packId: 'pack_survival_01', title: 'Nolol Maalmeedka', sub: 'Caawimaad, bas, dukaamo & codsi edeb leh' }
  ];
</script>

<div class="space-y-4">
  <!-- 30-Second First-Run Onboarding (Only shown until user picks a goal) -->
  {#if !onboardingGoal}
    <div class="bg-white rounded-3xl p-5 border-2 border-teal-600 shadow-sm space-y-3">
      <div>
        <span class="text-[11px] font-extrabold uppercase tracking-wide text-teal-700">Soo Dhowow</span>
        <h2 class="text-lg font-extrabold text-slate-900 mt-0.5">Maxaad maanta u diyaargaroobaysaa?</h2>
        <p class="text-xs text-slate-500">Dooro hal yool si aan kuugu diyaarinno tababarka ku habboon.</p>
      </div>
      <div class="space-y-2">
        {#each GOALS as g}
          <button
            type="button"
            onclick={() => onPickGoal(g.packId)}
            class="w-full p-3.5 rounded-2xl border border-slate-200 hover:border-teal-600 hover:bg-teal-50/60 flex items-center justify-between text-left transition"
          >
            <div>
              <div class="text-sm font-extrabold text-slate-900">{g.title}</div>
              <div class="text-xs text-slate-500">{g.sub}</div>
            </div>
            <ChevronRight class="w-4 h-4 text-teal-700 shrink-0" />
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <!-- 1. Calm Beat-Yesterday Hero Card -->
  <div class="bg-gradient-to-br from-teal-700 to-teal-900 text-white rounded-3xl p-5 shadow-sm space-y-4">
    <div class="flex items-center justify-between">
      <span class="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-teal-950/50 text-teal-100">
        <Award class="w-3.5 h-3.5 text-amber-300" />
        <span>{stats.rank.titleSo}</span>
      </span>
      <span class="inline-flex items-center gap-1 text-xs font-bold text-amber-300">
        <Flame class="w-3.5 h-3.5" />
        <span>{stats.streakDays} Maalin</span>
      </span>
    </div>

    <div class="grid grid-cols-2 gap-3 bg-teal-950/40 rounded-2xl p-3.5">
      <div>
        <p class="text-[11px] text-teal-200">Shalay</p>
        <p class="text-xl font-extrabold">{stats.yesterdayXp} XP</p>
      </div>
      <div class="border-l border-teal-700/60 pl-3">
        <p class="text-[11px] text-teal-200">Maanta</p>
        <p class="text-xl font-extrabold text-amber-300">{stats.todayXp} XP</p>
      </div>
    </div>

    <p class="text-xs font-semibold text-teal-50">{deltaText}</p>

    <div class="flex gap-2">
      <button
        type="button"
        onclick={onStartToday}
        class="flex-1 py-3 px-4 rounded-2xl bg-white text-teal-950 text-sm font-extrabold inline-flex items-center justify-center gap-2 active:scale-95 transition"
      >
        <Play class="w-4 h-4 fill-current" />
        <span>Bilow Tababarka</span>
      </button>

      <button
        type="button"
        onclick={() => (showLibrary = true)}
        class="py-3 px-3.5 rounded-2xl bg-teal-950/50 text-white text-xs font-bold inline-flex items-center gap-1.5"
        title="Mowduucyada"
      >
        <Layers class="w-4 h-4" />
        <span>Mowduucyo</span>
      </button>
    </div>
  </div>

  <!-- 2. Today's 3 Fresh Pool Words -->
  {#if dailyWords.length > 0}
    <div class="bg-white rounded-3xl p-4 border border-slate-200 space-y-2.5">
      <div class="flex items-center justify-between">
        <h3 class="text-sm font-extrabold text-slate-900 inline-flex items-center gap-1.5">
          <Sparkles class="w-4 h-4 text-teal-700" />
          <span>Erayada Maanta</span>
        </h3>
        <span class="text-[11px] font-bold text-amber-700">2× XP</span>
      </div>
      <div class="grid grid-cols-3 gap-2">
        {#each dailyWords as w}
          <button
            type="button"
            onclick={() => onOpenWord(w)}
            class="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-left hover:border-teal-600 transition"
          >
            <div class="text-xs font-extrabold text-slate-900 break-words">{w.wordEn}</div>
            <div class="text-[11px] text-teal-800 break-words mt-0.5">{w.wordSo}</div>
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <!-- 3. Weak-Spot Rematch (Only when user has <85% items) -->
  {#if rematches.length > 0}
    <div class="bg-amber-50 border border-amber-200 rounded-3xl p-4 space-y-2">
      <h3 class="text-sm font-extrabold text-amber-950 inline-flex items-center gap-1.5">
        <Swords class="w-4 h-4 text-amber-700" />
        <span>La Tartan Shalay</span>
      </h3>
      {#each rematches.slice(0, 2) as item}
        <button
          type="button"
          onclick={() => onOpenPack(item.pack, item.frameIndex, item.slotIndex)}
          class="w-full bg-white rounded-xl p-2.5 border border-amber-200 flex items-center justify-between gap-2 text-left"
        >
          <div class="min-w-0">
            <p class="text-xs font-bold text-slate-900 truncate">{item.sentenceSo}</p>
            <p class="text-[11px] text-slate-500">Hore: {item.lastScore}%</p>
          </div>
          <ChevronRight class="w-4 h-4 text-amber-700 shrink-0" />
        </button>
      {/each}
    </div>
  {/if}

  <!-- 4. Before vs After Voice Vault -->
  {#if baselineClip}
    <div class="bg-white rounded-3xl p-4 border border-slate-200 space-y-2.5">
      <div class="flex items-center gap-2">
        <Headphones class="w-4 h-4 text-teal-700" />
        <div>
          <h3 class="text-sm font-extrabold text-slate-900">Horumarka Codkaaga (Before vs After)</h3>
          <p class="text-[11px] text-slate-500">Maqal farqiga codkaagii hore iyo maanta</p>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          onclick={() => playVaultClip(baselineClip)}
          class="p-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-left"
        >
          <div class="text-[11px] font-bold text-slate-500">Bilowgaagii</div>
          <div class="text-xs font-extrabold text-slate-900 truncate mt-0.5">{baselineClip.phraseEn}</div>
        </button>

        <button
          type="button"
          disabled={!latestClip}
          onclick={() => playVaultClip(latestClip)}
          class="p-2.5 rounded-2xl border text-left {latestClip
            ? 'bg-teal-50 border-teal-200 text-teal-950'
            : 'bg-slate-50 border-slate-100 text-slate-400'}"
        >
          <div class="text-[11px] font-bold">Maanta</div>
          <div class="text-xs font-extrabold truncate mt-0.5">
            {latestClip ? latestClip.phraseEn : 'Wuu imaanayaa...'}
          </div>
        </button>
      </div>
    </div>
  {/if}
</div>

<!-- Explore All Topics Modal Sheet (Keeps Home clean!) -->
{#if showLibrary}
  <div class="fixed inset-0 bg-slate-900/40 z-50 flex items-end sm:items-center justify-center p-3">
    <div class="bg-white w-full max-w-md rounded-3xl p-4 space-y-3 max-h-[80vh] overflow-y-auto shadow-xl">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-extrabold text-slate-900">Mowduucyada Nolosha</h3>
        <button type="button" onclick={() => (showLibrary = false)} class="p-1.5 rounded-xl bg-slate-100">
          <X class="w-4 h-4" />
        </button>
      </div>
      <div class="space-y-2">
        {#each packs as pack}
          <button
            type="button"
            onclick={() => { showLibrary = false; onOpenPack(pack); }}
            class="w-full p-3.5 rounded-2xl border border-slate-200 hover:border-teal-600 flex items-center justify-between text-left"
          >
            <div>
              <div class="text-sm font-extrabold text-slate-900">{pack.titleSo}</div>
              <div class="text-xs text-slate-500">{pack.titleEn}</div>
            </div>
            <ChevronRight class="w-4 h-4 text-teal-700" />
          </button>
        {/each}
      </div>
    </div>
  </div>
{/if}
