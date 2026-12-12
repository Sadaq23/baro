<script lang="ts">
  import { ChevronDown, ChevronLeft, ChevronRight, Layers, X } from '@lucide/svelte';
  import type {
    SentenceFrame,
    StarterItem,
    StoredPack,
    StreetSpeedItem
  } from '../../core/storage/db';
  import { audioEngine } from '../../core/audio/AudioEngine';
  import { safeAudioUrl, safeSvgPath } from '../../core/security/sanitize';
  import PracticeCard from './PracticeCard.svelte';

  interface Props {
    packs: StoredPack[];
    activePack: StoredPack;
    itemIdx: number;
    slotIdx: number;
    onSelectPack: (pack: StoredPack) => void;
    onChangeIndex: (nextIdx: number) => void;
    onChangeSlot: (nextSlotIdx: number) => void;
    onPassed: (itemId: string, scorePct: number, isChallenge: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let {
    packs,
    activePack,
    itemIdx,
    slotIdx,
    onSelectPack,
    onChangeIndex,
    onChangeSlot,
    onPassed
  }: Props = $props();

  let showTopicSheet = $state(false);
  let streetChoice = $state<string | null>(null);

  const items = $derived(activePack.items ?? []);
  const currentItem = $derived(items[itemIdx] ?? items[0]);
  const activeFrame = $derived(activePack.kind === 'sentence_frame' ? (currentItem as SentenceFrame) : null);
  const activeSlot = $derived(activeFrame ? (activeFrame.slots[slotIdx] ?? activeFrame.slots[0]) : null);
  const activeStarter = $derived(activePack.kind === 'starter_vocab' ? (currentItem as StarterItem) : null);
  const activeStreet = $derived(activePack.kind === 'street_speed' ? (currentItem as StreetSpeedItem) : null);
  const streetOptions = $derived(activeStreet ? [activeStreet.exampleEn, activeStreet.distractorEn].sort() : []);

  $effect(() => {
    const _id = activeStreet?.id;
    streetChoice = null;
  });

  async function answerStreet(opt: string) {
    if (!activeStreet) return;
    streetChoice = opt;
    if (opt === activeStreet.exampleEn) await onPassed(activeStreet.id, 95, true);
  }
</script>

<div class="space-y-3.5">
  <div class="flex items-center justify-between gap-2 bg-white rounded-2xl px-4 py-3 border border-slate-200/80">
    <div class="flex items-center gap-2.5 min-w-0">
      <Layers class="w-4 h-4 text-teal-700 shrink-0" />
      <div class="min-w-0">
        <p class="text-xs font-extrabold text-slate-900 truncate">{activePack.titleSo}</p>
        <p class="text-[11px] text-slate-500 truncate">{activePack.titleEn}</p>
      </div>
    </div>

    <button
      type="button"
      onclick={() => (showTopicSheet = true)}
      class="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
    >
      <span>Beddel</span>
      <ChevronDown class="w-3.5 h-3.5" />
    </button>
  </div>

  {#if activeFrame && activeSlot}
    <div class="grid grid-cols-3 gap-2">
      {#each activeFrame.slots as slot, i}
        <button
          type="button"
          onclick={() => { audioEngine.stopAll(); onChangeSlot(i); }}
          class="p-2.5 rounded-2xl border text-left transition flex flex-col gap-1 {i === slotIdx
            ? 'border-teal-600 bg-teal-50/70 ring-1 ring-teal-600'
            : 'border-slate-200/80 bg-white'}"
        >
          <img src={safeSvgPath(slot.svgAsset)} alt="" class="w-6 h-6" />
          <span class="text-xs font-bold text-slate-900 leading-tight break-words">{slot.wordEn}</span>
          <span class="text-[10px] text-slate-500 leading-tight break-words">{slot.wordSo}</span>
        </button>
      {/each}
    </div>

    <PracticeCard
      itemId={activeSlot.id}
      promptSo={activeSlot.fullSentenceSo}
      targetEn={activeSlot.fullSentenceEn}
      audioEnFile={activeSlot.audioEnHash}
      audioSoFile={activeSlot.audioSoHash}
      tipSo={activeFrame.grammarBridgeSo}
      soundTraps={activeSlot.soundTraps ?? []}
      {onPassed}
    />
  {:else if activeStarter}
    <PracticeCard
      itemId={activeStarter.id}
      promptSo={`${activeStarter.titleSo}: ${activeStarter.phraseSo}`}
      targetEn={activeStarter.phraseEn}
      audioEnFile={activeStarter.audioEnHash}
      audioSoFile={activeStarter.audioSoHash}
      tipSo={activeStarter.tipSo}
      {onPassed}
    />
  {:else if activeStreet}
    <div class="bg-white rounded-3xl border border-slate-200/80 p-5 space-y-4">
      <div>
        <span class="text-[11px] font-bold uppercase text-indigo-700">Hadalka Dhaqsaha leh</span>
        <div class="flex items-baseline gap-2 mt-1">
          <span class="text-2xl font-extrabold text-indigo-900">"{activeStreet.streetPhrase}"</span>
          <span class="text-sm font-semibold text-slate-500">= "{activeStreet.bookPhrase}"</span>
        </div>
      </div>

      <div class="bg-slate-50 rounded-2xl p-3.5 border border-slate-200 space-y-1.5">
        <p class="text-base font-extrabold text-slate-900">{activeStreet.exampleEn}</p>
        <p class="text-sm font-semibold text-teal-800">{activeStreet.exampleSo}</p>
        <p class="text-xs text-slate-600 pt-1">{activeStreet.tipSo}</p>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          onclick={() => { const u = safeAudioUrl(activeStreet?.audioBookHash); if (u) audioEngine.playUrl(u, 0.75); }}
          class="py-2.5 rounded-2xl bg-slate-100 text-slate-800 text-xs font-bold"
        >
          Tartiib (0.75x)
        </button>
        <button
          type="button"
          onclick={() => { const u = safeAudioUrl(activeStreet?.audioBookHash); if (u) audioEngine.playUrl(u, 1.2); }}
          class="py-2.5 rounded-2xl bg-indigo-600 text-white text-xs font-extrabold"
        >
          Xawaaraha Dhabta (1.2x)
        </button>
      </div>

      <div class="space-y-2 pt-1">
        <p class="text-xs font-bold text-slate-700">Dooro jumladda aad maqashay:</p>
        {#each streetOptions as opt}
          <button
            type="button"
            onclick={() => answerStreet(opt)}
            class="w-full p-3 rounded-2xl border text-left text-xs font-bold transition {streetChoice === opt
              ? opt === activeStreet.exampleEn
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                : 'bg-rose-50 border-rose-400 text-rose-900'
              : 'bg-slate-50 border-slate-200 text-slate-900'}"
          >
            {opt}
          </button>
        {/each}
      </div>
    </div>
  {/if}

  <div class="flex items-center justify-between pt-1">
    <button
      type="button"
      disabled={itemIdx === 0}
      onclick={() => { audioEngine.stopAll(); onChangeIndex(itemIdx - 1); }}
      class="inline-flex items-center gap-1 px-4 py-2.5 rounded-2xl bg-white border border-slate-200 text-sm font-bold text-slate-700 disabled:opacity-40"
    >
      <ChevronLeft class="w-4 h-4" />
      <span>Hore</span>
    </button>

    <button
      type="button"
      disabled={itemIdx >= items.length - 1}
      onclick={() => { audioEngine.stopAll(); onChangeIndex(itemIdx + 1); }}
      class="inline-flex items-center gap-1 px-5 py-2.5 rounded-2xl bg-teal-700 text-white text-sm font-bold disabled:opacity-40"
    >
      <span>Xiga</span>
      <ChevronRight class="w-4 h-4" />
    </button>
  </div>
</div>

{#if showTopicSheet}
  <div class="fixed inset-0 bg-slate-900/40 z-50 flex items-end sm:items-center justify-center p-3">
    <div class="bg-white w-full max-w-md rounded-3xl p-4 space-y-3 max-h-[80vh] overflow-y-auto shadow-xl">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-extrabold text-slate-900">Dooro Mowduuca</h3>
        <button type="button" onclick={() => (showTopicSheet = false)} class="p-1.5 rounded-xl bg-slate-100">
          <X class="w-4 h-4" />
        </button>
      </div>
      <div class="space-y-2">
        {#each packs as pack}
          <button
            type="button"
            onclick={() => { onSelectPack(pack); showTopicSheet = false; }}
            class="w-full p-3.5 rounded-2xl border text-left transition {pack.packId === activePack.packId
              ? 'border-teal-600 bg-teal-50'
              : 'border-slate-200'}"
          >
            <div class="text-sm font-extrabold text-slate-900">{pack.titleSo}</div>
            <div class="text-xs text-slate-500">{pack.titleEn}</div>
          </button>
        {/each}
      </div>
    </div>
  </div>
{/if}
