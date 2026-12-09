<script lang="ts">
  import type { DialogueScenario, SentenceFrame, StoredPack } from '../../core/storage/db';
  import type { AudioSessionFSM, AudioState } from '../../core/audio/AudioSessionFSM';
  import type { PoolWord } from '../../core/storage/WordPoolStore';
  import WordLessonCard from './WordLessonCard.svelte';

  interface SearchSentence {
    id: string;
    en: string;
    so: string;
    packTitleSo: string;
    audioHash?: string | null;
    soundTraps: ('P_B' | 'V_F' | 'TH')[];
  }

  interface Props {
    packs: StoredPack[];
    wordPool: PoolWord[];
    initialWord?: PoolWord | null;
    fsm: AudioSessionFSM;
    audioState: AudioState;
    onScoreRecorded: (itemId: string, scorePct: number, isTest: boolean, passed: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { packs, wordPool, initialWord = null, fsm, audioState, onScoreRecorded }: Props = $props();

  let query = $state('');
  let trapFilter = $state<'ALL' | 'P_B' | 'V_F' | 'TH'>('ALL');
  let selectedWord = $state<PoolWord | null>(null);

  $effect(() => {
    if (initialWord) selectedWord = initialWord;
  });

  const TRAP_GUIDES: Record<'P_B' | 'V_F' | 'TH', { title: string; guide: string }> = {
    P_B: {
      title: 'P vs B (Sida: Pen / Paper / Paycheck)',
      guide: "Af-Soomaaliga ma laha 'P'. Labada dibnood isku dheji kadibna neef xooggan ku soo saar si aysan u noqon 'B'."
    },
    V_F: {
      title: 'V vs F (Sida: Very / Fever / Delivery)',
      guide: "Af-Soomaaliga ma laha 'V'. Ilkaha sare dibinta hoose saar, kadibna dhuunta ka soo saar cod gariir leh."
    },
    TH: {
      title: 'TH (Sida: This / Thank / Think)',
      guide: "Caaradda carrabka si fudud ugu qabo ilkaha hore dhexdooda oo neef soo mari — ha ka dhigin 'D' ama 'T'."
    }
  };

  const filteredWords = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return wordPool.filter((w) => {
      const matchesTrap = trapFilter === 'ALL' || w.soundTraps.includes(trapFilter);
      if (!matchesTrap) return false;
      if (!q) return true;
      return w.wordEn.toLowerCase().includes(q) || w.wordSo.toLowerCase().includes(q) || w.category.includes(q);
    });
  });

  const allSentences = $derived.by(() => {
    const list: SearchSentence[] = [];
    for (const pack of packs) {
      if (pack.kind === 'sentence_frame') {
        for (const frm of pack.items as SentenceFrame[]) {
          for (const sl of frm.slots) {
            list.push({ id: sl.id, en: sl.fullSentenceEn, so: sl.fullSentenceSo, packTitleSo: pack.titleSo, audioHash: sl.audioEnHash, soundTraps: sl.soundTraps || [] });
          }
        }
      } else if (pack.kind === 'dialogue') {
        for (const dlg of pack.items as DialogueScenario[]) {
          for (const trn of dlg.turns) {
            for (const opt of trn.options) {
              list.push({ id: opt.id, en: opt.textEn, so: opt.textSo, packTitleSo: dlg.titleSo, audioHash: opt.audioEnHash, soundTraps: opt.soundTraps || [] });
            }
          }
        }
      }
    }
    return list;
  });

  const filteredSentences = $derived.by(() => {
    const q = query.trim().toLowerCase();
    if (!q && trapFilter === 'ALL') return [];
    return allSentences.filter((item) => {
      const matchesTrap = trapFilter === 'ALL' || item.soundTraps.includes(trapFilter);
      if (!matchesTrap) return false;
      if (!q) return true;
      return item.en.toLowerCase().includes(q) || item.so.toLowerCase().includes(q);
    });
  });
</script>

{#if selectedWord}
  <WordLessonCard
    word={selectedWord}
    pool={wordPool}
    {fsm}
    {audioState}
    onBack={() => (selectedWord = null)}
    {onScoreRecorded}
  />
{:else}
  <div class="space-y-3">
    <div class="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs space-y-3">
      <div>
        <h2 class="text-base font-bold text-slate-900">🔍 Barkadda Erayada (Tap to Learn)</h2>
        <p class="text-xs text-slate-500">Eray walba taabo si aad u maqasho, jumlad u geliso, una baratid</p>
      </div>

      <input
        type="search"
        bind:value={query}
        placeholder="Raadi Ingiriisi ama Soomaali (tusaale: allergy, rasiid, landlord)..."
        class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
      />

      <div class="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onclick={() => (trapFilter = 'ALL')}
          class="shrink-0 px-3 py-1 rounded-full text-xs font-semibold border {trapFilter === 'ALL'
            ? 'bg-slate-900 text-white border-slate-900'
            : 'bg-white text-slate-600 border-slate-200'}"
        >
          Dhammaan
        </button>
        {#each ['P_B', 'V_F', 'TH'] as t}
          <button
            type="button"
            onclick={() => (trapFilter = t as 'P_B' | 'V_F' | 'TH')}
            class="shrink-0 px-3 py-1 rounded-full text-xs font-semibold border {trapFilter === t
              ? 'bg-sky-600 text-white border-sky-600'
              : 'bg-sky-50 text-sky-900 border-sky-200'}"
          >
            🎯 {t.replace('_', ' / ')}
          </button>
        {/each}
      </div>

      {#if trapFilter !== 'ALL'}
        <div class="bg-sky-50 border border-sky-200 rounded-2xl p-3 space-y-1">
          <p class="text-xs font-bold text-sky-950">{TRAP_GUIDES[trapFilter].title}</p>
          <p class="text-xs text-sky-900 leading-relaxed">{TRAP_GUIDES[trapFilter].guide}</p>
        </div>
      {/if}
    </div>

    <!-- Tap-to-Learn Word Pool Results -->
    <div class="space-y-2">
      {#each filteredWords.slice(0, 30) as w (w.id)}
        <div class="bg-white rounded-2xl p-3 border border-slate-200 flex items-center justify-between gap-2.5 hover:border-teal-500 transition">
          <button
            type="button"
            onclick={() => { fsm.stopAll(); selectedWord = w; }}
            class="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <img src="/{w.svgAsset}" alt="" class="w-9 h-9 shrink-0" />
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-slate-900">{w.wordEn}</div>
              <div class="text-xs text-teal-800 truncate">{w.wordSo}</div>
            </div>
          </button>

          <div class="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onclick={() => fsm.playNative(`/audio/${w.audioHash}`, 1.0)}
              class="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
            >
              ▶
            </button>
            <button
              type="button"
              onclick={() => { fsm.stopAll(); selectedWord = w; }}
              class="px-3 py-1.5 rounded-xl bg-teal-600 text-white text-xs font-bold"
            >
              Baro →
            </button>
          </div>
        </div>
      {/each}

      {#if filteredSentences.length > 0}
        <p class="text-[11px] font-bold uppercase text-slate-500 px-1 pt-2">Jumlado La Mid ah:</p>
        {#each filteredSentences.slice(0, 15) as item (item.id)}
          <div class="bg-white rounded-2xl p-3 border border-slate-200 flex items-center justify-between gap-3">
            <div class="min-w-0">
              <p class="text-xs font-bold text-slate-900">{item.en}</p>
              <p class="text-xs text-slate-600 mt-0.5">{item.so}</p>
            </div>
            {#if item.audioHash}
              <button type="button" onclick={() => fsm.playNative(`/audio/${item.audioHash}`, 1.0)} class="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold shrink-0">
                ▶
              </button>
            {/if}
          </div>
        {/each}
      {/if}

      {#if filteredWords.length === 0 && filteredSentences.length === 0}
        <div class="bg-white rounded-2xl p-6 text-center text-xs text-slate-500 border border-slate-200">
          Erayga "{query}" lama helin.
        </div>
      {/if}
    </div>
  </div>
{/if}
