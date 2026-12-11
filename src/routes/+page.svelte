<script lang="ts">
  import { onMount } from 'svelte';
  import { Capacitor } from '@capacitor/core';
  import { BookOpen, Flame, Home, MessageCircle, User } from '@lucide/svelte';
  import {
    db,
    type DialogueScenario,
    type StoredPack,
    type StoredWordRow
  } from '../core/storage/db';
  import { audioEngine } from '../core/audio/AudioEngine';
  import { ensureWordPoolIndexed, syncPackCatalog } from '../core/storage/ContentRepository';
  import {
    findRematchTargets,
    getDateKey,
    loadDashboardStats,
    recordAttempt,
    type DashboardStats,
    type RematchTarget
  } from '../core/progress/StatsEngine';
  import { safeSvgPath } from '../core/security/sanitize';
  import CalmHome from '../features/home/CalmHome.svelte';
  import PracticeSession from '../features/practice/PracticeSession.svelte';
  import ConversationRoom from '../features/roleplay/ConversationRoom.svelte';
  import WordPoolView from '../features/words/WordPoolView.svelte';
  import VaultBackupModal from '../features/profile/VaultBackupModal.svelte';

  type Tab = 'HOME' | 'PRACTICE' | 'ROLEPLAY' | 'WORDS';

  let activeTab = $state<Tab>('HOME');
  let packs = $state<StoredPack[]>([]);
  let activePack = $state<StoredPack | null>(null);
  let itemIdx = $state(0);
  let slotIdx = $state(0);
  let selectedWord = $state<StoredWordRow | null>(null);
  let dailyWords = $state<StoredWordRow[]>([]);
  let onboardingGoal = $state<string | null>(null);
  let showProfile = $state(false);
  let loading = $state(true);

  let stats = $state<DashboardStats>({
    todayXp: 0,
    yesterdayXp: 0,
    totalXp: 0,
    streakDays: 0,
    rank: { titleSo: 'Bilaabe', badge: '', nextXp: 100 }
  });
  let rematches = $state<RematchTarget[]>([]);

  const practicePacks = $derived(packs.filter((p) => p.kind !== 'dialogue'));
  const dialogueScenarios = $derived(
    packs.filter((p) => p.kind === 'dialogue').flatMap((p) => p.items as DialogueScenario[])
  );

  async function refreshStats() {
    stats = await loadDashboardStats();
    rematches = await findRematchTargets(packs);
    const totalWords = await db.wordPool.count();
    if (totalWords > 0) {
      const key = getDateKey(0);
      let h = 0;
      for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
      const offset = totalWords > 3 ? h % (totalWords - 3) : 0;
      dailyWords = await db.wordPool.offset(offset).limit(3).toArray();
    }
  }

  onMount(async () => {
    if (!Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/service-worker.js').catch(() => {});
    }

    packs = await syncPackCatalog();
    await ensureWordPoolIndexed();

    const goalMeta = await db.meta.get('onboarding_goal');
    onboardingGoal = goalMeta?.value ?? null;

    const preferred =
      (onboardingGoal && packs.find((p) => p.packId === onboardingGoal)) ||
      packs.find((p) => p.packId === 'pack_survival_01') ||
      practicePacks[0] ||
      packs[0];
    if (preferred) activePack = preferred;

    await refreshStats();
    loading = false;
  });

  function switchTab(tab: Tab) {
    audioEngine.stopAll();
    if (tab !== 'WORDS') selectedWord = null;
    activeTab = tab;
  }

  async function pickOnboardingGoal(packId: string) {
    await db.meta.put({ key: 'onboarding_goal', value: packId });
    onboardingGoal = packId;
    const found = packs.find((p) => p.packId === packId);
    if (found) openPack(found);
  }

  function openPack(pack: StoredPack, nextItemIdx = 0, nextSlotIdx = 0) {
    audioEngine.stopAll();
    if (pack.kind === 'dialogue') {
      activeTab = 'ROLEPLAY';
      return;
    }
    activePack = pack;
    itemIdx = nextItemIdx;
    slotIdx = nextSlotIdx;
    activeTab = 'PRACTICE';
  }

  function openWord(word: StoredWordRow) {
    audioEngine.stopAll();
    selectedWord = word;
    activeTab = 'WORDS';
  }

  async function handlePassed(itemId: string, scorePct: number, isChallenge: boolean) {
    const cur = activePack?.items[itemIdx] as { id?: string } | undefined;
    const res = await recordAttempt(
      itemId,
      activePack?.packId ?? 'word_pool',
      cur?.id ?? 'word_pool',
      scorePct,
      isChallenge,
      scorePct >= 70
    );
    await refreshStats();
    return res;
  }
</script>

<svelte:head>
  <title>HadalEng</title>
  <link rel="manifest" href="/manifest.webmanifest" />
</svelte:head>

<main class="min-h-screen bg-slate-100 pt-4 pb-24 px-3 sm:px-4">
  <div class="max-w-lg mx-auto space-y-3.5">
    <!-- Clean Minimal Header -->
    <header class="flex items-center justify-between gap-2">
      <button type="button" onclick={() => switchTab('HOME')} class="flex items-center gap-2.5 text-left">
        <img src={safeSvgPath('svg/app_icon.svg')} alt="HadalEng" class="w-9 h-9 rounded-xl shadow-xs" />
        <div>
          <h1 class="text-lg font-extrabold text-slate-900 leading-none">HadalEng</h1>
          <p class="text-[11px] font-semibold text-teal-700 mt-0.5">{stats.rank.titleSo}</p>
        </div>
      </button>

      <div class="flex items-center gap-1.5">
        <div class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-xs font-extrabold text-amber-600">
          <Flame class="w-3.5 h-3.5" />
          <span>{stats.streakDays}</span>
        </div>
        <div class="px-2.5 py-1 rounded-full bg-teal-700 text-white text-xs font-extrabold">
          {stats.todayXp} XP
        </div>
        <button
          type="button"
          onclick={() => (showProfile = true)}
          class="p-2 rounded-full bg-white border border-slate-200 text-slate-700"
          title="Kaydka & Dejinta"
        >
          <User class="w-4 h-4" />
        </button>
      </div>
    </header>

    {#if loading}
      <div class="bg-white rounded-3xl p-8 text-center text-sm text-slate-500">
        Waa la diyaarinayaa...
      </div>
    {:else if activeTab === 'HOME'}
      <CalmHome
        {packs}
        {stats}
        {rematches}
        {dailyWords}
        {onboardingGoal}
        onPickGoal={pickOnboardingGoal}
        onStartToday={() => activePack && openPack(activePack)}
        onOpenPack={openPack}
        onOpenWord={openWord}
      />
    {:else if activeTab === 'PRACTICE' && activePack}
      <PracticeSession
        packs={practicePacks}
        {activePack}
        {itemIdx}
        {slotIdx}
        onSelectPack={(p) => { activePack = p; itemIdx = 0; slotIdx = 0; }}
        onChangeIndex={(i) => { itemIdx = i; slotIdx = 0; }}
        onChangeSlot={(s) => (slotIdx = s)}
        onPassed={handlePassed}
      />
    {:else if activeTab === 'ROLEPLAY'}
      <ConversationRoom scenarios={dialogueScenarios} onPassed={handlePassed} />
    {:else if activeTab === 'WORDS'}
      <WordPoolView initialWord={selectedWord} onPassed={handlePassed} />
    {/if}
  </div>
</main>

{#if showProfile}
  <VaultBackupModal {packs} onClose={() => (showProfile = false)} onRestored={refreshStats} />
{/if}

<!-- Clean 3-Tab Bottom Navigation (60fps solid white, Lucide icons, zero emojis) -->
<nav class="fixed bottom-0 inset-x-0 bg-white border-t border-slate-200 z-40">
  <div class="max-w-lg mx-auto grid grid-cols-3 h-16">
    <button
      type="button"
      onclick={() => switchTab('HOME')}
      class="flex flex-col items-center justify-center gap-1 text-[11px] font-bold {activeTab === 'HOME' || activeTab === 'PRACTICE'
        ? 'text-teal-700'
        : 'text-slate-500'}"
    >
      <Home class="w-5 h-5" />
      <span>Hoyga</span>
    </button>

    <button
      type="button"
      onclick={() => switchTab('ROLEPLAY')}
      class="flex flex-col items-center justify-center gap-1 text-[11px] font-bold {activeTab === 'ROLEPLAY'
        ? 'text-teal-700'
        : 'text-slate-500'}"
    >
      <MessageCircle class="w-5 h-5" />
      <span>Sheeko</span>
    </button>

    <button
      type="button"
      onclick={() => switchTab('WORDS')}
      class="flex flex-col items-center justify-center gap-1 text-[11px] font-bold {activeTab === 'WORDS'
        ? 'text-teal-700'
        : 'text-slate-500'}"
    >
      <BookOpen class="w-5 h-5" />
      <span>Erayo</span>
    </button>
  </div>
</nav>
