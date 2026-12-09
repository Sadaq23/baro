<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import {
    db,
    type DialogueScenario,
    type PackIndexEntry,
    type SentenceFrame,
    type StarterItem,
    type StoredPack,
    type StreetSpeedItem
  } from '../core/storage/db';
  import { AudioSessionFSM, type AudioState } from '../core/audio/AudioSessionFSM';
  import { cachePackAudio, evictPackAudio, isPackCached } from '../core/audio/AudioCache';
  import {
    findRematchTargets,
    getDateKey,
    loadDashboardStats,
    recordAttempt,
    type DashboardStats,
    type RematchTarget
  } from '../core/progress/StatsEngine';
  import { loadWordPool, pickDailyPoolWords, type PoolWord } from '../core/storage/WordPoolStore';
  import HomeDashboard from '../features/home/HomeDashboard.svelte';
  import LessonCard from '../features/sentence-drill/LessonCard.svelte';
  import DialogueCard from '../features/roleplay/DialogueCard.svelte';
  import PocketSearch from '../features/search/PocketSearch.svelte';
  import StarterCard from '../features/starter/StarterCard.svelte';
  import StreetSpeedCard from '../features/street-speed/StreetSpeedCard.svelte';

  type NavTab = 'HOME' | 'LESSONS' | 'ROLEPLAY' | 'SEARCH';

  let activeTab = $state<NavTab>('HOME');
  let allPacks = $state<StoredPack[]>([]);
  let wordPool = $state<PoolWord[]>([]);
  let dailyWords = $state<PoolWord[]>([]);
  let selectedPoolWord = $state<PoolWord | null>(null);

  let activePack = $state<StoredPack | null>(null);
  let currentIdx = $state(0);
  let initialSlotIdx = $state(0);
  let audioState = $state<AudioState>('IDLE');
  let loading = $state(true);
  let fatalUiError = $state('');

  let stats = $state<DashboardStats>({
    todayXp: 0,
    yesterdayXp: 0,
    totalXp: 0,
    streakDays: 0,
    rank: { titleSo: 'Bilaabe', badge: '🌱', nextXp: 100 }
  });
  let rematches = $state<RematchTarget[]>([]);

  let offlineReady = $state(false);
  let downloadingOffline = $state(false);
  let downloadProgress = $state('');

  const fsm = new AudioSessionFSM((s) => (audioState = s));

  const lessonPacks = $derived(allPacks.filter((p) => p.kind !== 'dialogue'));
  const roleplayPacks = $derived(allPacks.filter((p) => p.kind === 'dialogue'));
  const activeItems = $derived(activePack?.items ?? []);

  async function selectPack(pack: StoredPack, frameIdx = 0, slotIdx = 0) {
    fsm.stopAll();
    activePack = pack;
    currentIdx = frameIdx;
    initialSlotIdx = slotIdx;
    offlineReady = await isPackCached(pack.items);
  }

  async function switchTab(tab: NavTab) {
    fsm.stopAll();
    if (tab !== 'SEARCH') selectedPoolWord = null;
    activeTab = tab;
    if (tab === 'LESSONS' && activePack?.kind === 'dialogue' && lessonPacks[0]) {
      await selectPack(lessonPacks[0]);
    } else if (tab === 'ROLEPLAY' && activePack?.kind !== 'dialogue' && roleplayPacks[0]) {
      await selectPack(roleplayPacks[0]);
    }
  }

  async function openPackFromHome(pack: StoredPack, frameIdx = 0, slotIdx = 0) {
    await selectPack(pack, frameIdx, slotIdx);
    activeTab = pack.kind === 'dialogue' ? 'ROLEPLAY' : 'LESSONS';
  }

  function openWordFromHome(word: PoolWord) {
    fsm.stopAll();
    selectedPoolWord = word;
    activeTab = 'SEARCH';
  }

  async function refreshDashboard() {
    stats = await loadDashboardStats();
    rematches = await findRematchTargets(allPacks);
    const learnedRows = await db.progress.toArray();
    const learnedIds = new Set(learnedRows.map((r) => r.slotId));
    dailyWords = pickDailyPoolWords(wordPool, learnedIds, getDateKey(0), 3);
  }

  onMount(async () => {
    window.addEventListener('error', (e) => {
      fatalUiError = `JS Error: ${e.message}`;
    });
    window.addEventListener('unhandledrejection', (e) => {
      fatalUiError = `Async Error: ${e.reason?.message || e.reason}`;
    });

    // Register Service Worker ONLY on Web/PWA, never inside Capacitor Android APK
    const isNativeCap =
      typeof window !== 'undefined' && Boolean((window as any).Capacitor?.isNativePlatform?.());
    if (!isNativeCap && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/service-worker.js').catch(() => {});
    }

    try {
      const idxRes = await fetch('/data/packs_index.json');
      const idx = await idxRes.json();
      const entries = Object.values(idx) as PackIndexEntry[];

      for (const entry of entries) {
        const existing = await db.packs.get(entry.packId);
        if (!existing || existing.version < entry.version) {
          const res = await fetch(`/data/${entry.file}`);
          const rawPack = await res.json();
          const items = rawPack.frames?.length
            ? rawPack.frames
            : rawPack.dialogues?.length
            ? rawPack.dialogues
            : rawPack.starters?.length
            ? rawPack.starters
            : rawPack.streets || rawPack.items || [];
          await db.packs.put({
            packId: rawPack.packId,
            version: rawPack.version,
            level: rawPack.level || entry.level || 'L1_SENTENCE',
            kind: rawPack.kind || entry.kind || 'sentence_frame',
            titleEn: rawPack.titleEn,
            titleSo: rawPack.titleSo,
            sizeKb: entry.sizeKb || 100,
            items
          });
        }
      }
    } catch {
      // Offline fallback: load packs stored locally in IndexedDB
    }

    allPacks = (await db.packs.toArray()).sort((a, b) =>
      a.packId.slice(-2).localeCompare(b.packId.slice(-2))
    );
    wordPool = await loadWordPool();
    if (allPacks.length > 0) {
      await selectPack(lessonPacks[0] ?? allPacks[0]);
    }
    await refreshDashboard();
    loading = false;
  });

  onDestroy(() => fsm.dispose());

  async function toggleOffline() {
    if (!activePack) return;
    if (offlineReady) {
      await evictPackAudio(activePack.items);
      offlineReady = false;
      return;
    }
    downloadingOffline = true;
    const ok = await cachePackAudio(activePack.items, (done, total) => {
      downloadProgress = `${done}/${total}`;
    });
    offlineReady = ok;
    downloadingOffline = false;
  }

  async function handleScoreRecorded(
    itemId: string,
    scorePct: number,
    wasHiddenRecall: boolean,
    passed = true
  ) {
    const item = activeItems[currentIdx] as { id: string } | undefined;
    const res = await recordAttempt(
      itemId,
      activePack?.packId ?? 'word_pool',
      item?.id ?? 'word_pool',
      scorePct,
      wasHiddenRecall,
      passed
    );
    await refreshDashboard();
    return res;
  }
</script>

<svelte:head>
  <title>HadalEng — Ku Hadal Kalsooni</title>
  <link rel="manifest" href="/manifest.webmanifest" />
</svelte:head>

<main class="min-h-screen bg-slate-100 pt-4 pb-24 px-3 sm:px-4">
  <div class="max-w-lg mx-auto space-y-3">
    <header class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2.5">
        <img src="/svg/app_icon.svg" alt="HadalEng" class="w-9 h-9 rounded-xl shadow-xs" />
        <div>
          <h1 class="text-lg font-extrabold text-slate-900 leading-none">HadalEng</h1>
          <p class="text-[11px] font-semibold text-teal-700 mt-0.5">
            {stats.rank.badge} {stats.rank.titleSo}
          </p>
        </div>
      </div>

      <div class="flex items-center gap-1.5">
        {#if !loading && activePack && (activeTab === 'LESSONS' || activeTab === 'ROLEPLAY')}
          <button
            type="button"
            disabled={downloadingOffline}
            onclick={toggleOffline}
            class="px-2.5 py-1 rounded-full text-xs font-semibold border transition {offlineReady
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-white border-slate-200 text-slate-700'}"
          >
            {#if offlineReady}
              ✓ Offline
            {:else if downloadingOffline}
              ⏳ {downloadProgress}
            {:else}
              ⬇ Offline
            {/if}
          </button>
        {/if}

        <div class="px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-extrabold text-amber-600">
          🔥 {stats.streakDays}
        </div>
        <div class="px-2.5 py-1 rounded-full bg-teal-700 text-white text-xs font-extrabold">
          {stats.todayXp} XP
        </div>
      </div>
    </header>

    {#if fatalUiError}
      <div class="bg-rose-100 border border-rose-300 text-rose-950 rounded-2xl p-3 text-xs font-mono break-all">
        {fatalUiError}
      </div>
    {/if}

    {#if loading}
      <div class="bg-white rounded-3xl p-8 text-center text-sm text-slate-500">
        Waa la diyaarinayaa...
      </div>
    {:else if activeTab === 'HOME'}
      <HomeDashboard
        packs={allPacks}
        {stats}
        {rematches}
        {dailyWords}
        onOpenPack={openPackFromHome}
        onOpenWord={openWordFromHome}
        onProgressRestored={refreshDashboard}
      />
    {:else if activeTab === 'SEARCH'}
      <PocketSearch
        packs={allPacks}
        {wordPool}
        initialWord={selectedPoolWord}
        {fsm}
        {audioState}
        onScoreRecorded={handleScoreRecorded}
      />
    {:else if activePack && activeItems.length > 0}
      {#if activeTab === 'LESSONS' && lessonPacks.length > 1}
        <div class="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {#each lessonPacks as pack}
            <button
              type="button"
              onclick={() => selectPack(pack)}
              class="shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition {pack.packId === activePack?.packId
                ? 'bg-teal-600 text-white border-teal-600'
                : 'bg-white text-slate-700 border-slate-200'}"
            >
              {pack.titleSo}
            </button>
          {/each}
        </div>
      {/if}

      {#if activeItems[currentIdx]}
        {#if activeTab === 'LESSONS' && activePack.kind === 'starter_vocab'}
          <StarterCard
            item={activeItems[currentIdx] as StarterItem}
            {fsm}
            {audioState}
            onScoreRecorded={handleScoreRecorded}
          />
        {:else if activeTab === 'LESSONS' && activePack.kind === 'street_speed'}
          <StreetSpeedCard
            item={activeItems[currentIdx] as StreetSpeedItem}
            {fsm}
            onScoreRecorded={handleScoreRecorded}
          />
        {:else if activeTab === 'LESSONS' && activePack.kind === 'sentence_frame'}
          <LessonCard
            frame={activeItems[currentIdx] as SentenceFrame}
            packFrames={activeItems as SentenceFrame[]}
            {initialSlotIdx}
            {fsm}
            {audioState}
            onScoreRecorded={handleScoreRecorded}
          />
        {:else if activeTab === 'ROLEPLAY' && activePack.kind === 'dialogue'}
          <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {#each activeItems as dlg, i}
              <button
                type="button"
                onclick={() => { fsm.stopAll(); currentIdx = i; }}
                class="shrink-0 px-3 py-1 rounded-full text-xs font-semibold border transition {i === currentIdx
                  ? 'bg-teal-700 text-white border-teal-700'
                  : 'bg-white text-slate-700 border-slate-200'}"
              >
                {(dlg as DialogueScenario).titleSo}
              </button>
            {/each}
          </div>

          <DialogueCard
            scenario={activeItems[currentIdx] as DialogueScenario}
            {fsm}
            {audioState}
            onScoreRecorded={handleScoreRecorded}
          />
        {/if}
      {/if}

      <div class="flex items-center justify-between pt-1">
        <button
          type="button"
          disabled={currentIdx === 0}
          onclick={() => { fsm.stopAll(); currentIdx -= 1; initialSlotIdx = 0; }}
          class="px-4 py-2 rounded-xl bg-white border border-slate-200 text-sm font-semibold disabled:opacity-40"
        >
          ← Hore
        </button>

        <span class="text-xs font-bold text-slate-500">
          {activePack.titleSo}
        </span>

        <button
          type="button"
          disabled={currentIdx === activeItems.length - 1}
          onclick={() => { fsm.stopAll(); currentIdx += 1; initialSlotIdx = 0; }}
          class="px-4 py-2 rounded-xl bg-teal-600 text-white text-sm font-bold disabled:opacity-40"
        >
          Xiga →
        </button>
      </div>
    {/if}
  </div>
</main>

<nav class="fixed bottom-0 inset-x-0 bg-white/95 backdrop-blur border-t border-slate-200 z-40">
  <div class="max-w-lg mx-auto grid grid-cols-4 h-16">
    <button type="button" onclick={() => switchTab('HOME')} class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold {activeTab === 'HOME' ? 'text-teal-700' : 'text-slate-500'}">
      <span class="text-lg leading-none">🏠</span>
      <span>Hoyga</span>
    </button>
    <button type="button" onclick={() => switchTab('LESSONS')} class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold {activeTab === 'LESSONS' ? 'text-teal-700' : 'text-slate-500'}">
      <span class="text-lg leading-none">🧱</span>
      <span>Tababar</span>
    </button>
    <button type="button" onclick={() => switchTab('ROLEPLAY')} class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold {activeTab === 'ROLEPLAY' ? 'text-teal-700' : 'text-slate-500'}">
      <span class="text-lg leading-none">💬</span>
      <span>Sheeko</span>
    </button>
    <button type="button" onclick={() => switchTab('SEARCH')} class="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold {activeTab === 'SEARCH' ? 'text-teal-700' : 'text-slate-500'}">
      <span class="text-lg leading-none">🔍</span>
      <span>Erayo</span>
    </button>
  </div>
</nav>
