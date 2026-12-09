<script lang="ts">
  import type { DialogueScenario, SentenceFrame, StoredPack } from '../../core/storage/db';
  import type { AudioSessionFSM } from '../../core/audio/AudioSessionFSM';

  interface SearchItem {
    id: string;
    en: string;
    so: string;
    packTitleSo: string;
    audioHash?: string | null;
    soundTraps: ('P_B' | 'V_F' | 'TH')[];
  }

  interface Props {
    packs: StoredPack[];
    fsm: AudioSessionFSM;
  }

  let { packs, fsm }: Props = $props();

  let query = $state('');
  let trapFilter = $state<'ALL' | 'P_B' | 'V_F' | 'TH'>('ALL');

  const TRAP_GUIDES: Record<'P_B' | 'V_F' | 'TH', { title: string; guide: string }> = {
    P_B: {
      title: 'P vs B (Sida: Pen / Paper / Pay)',
      guide: "Af-Soomaaliga ma laha 'P'. Labada dibnood isku dheji kadibna neef xooggan ku soo saar si aysan u noqon 'B'."
    },
    V_F: {
      title: 'V vs F (Sida: Very / Fever / Driving)',
      guide: "Af-Soomaaliga ma laha 'V'. Ilkaha sare dibinta hoose saar, kadibna dhuunta ka soo saar cod gariir leh."
    },
    TH: {
      title: 'TH (Sida: This / Thank / Think)',
      guide: "Caaradda carrabka si fudud ugu qabo ilkaha hore dhexdooda oo neef soo mari — ha ka dhigin 'D' ama 'T'."
    }
  };

  const allEntries = $derived.by(() => {
    const list: SearchItem[] = [];
    for (const pack of packs) {
      if (pack.kind === 'sentence_frame') {
        for (const frm of pack.items as SentenceFrame[]) {
          for (const sl of frm.slots) {
            list.push({
              id: sl.id,
              en: sl.fullSentenceEn,
              so: sl.fullSentenceSo,
              packTitleSo: pack.titleSo,
              audioHash: sl.audioEnHash,
              soundTraps: sl.soundTraps || []
            });
          }
        }
      } else if (pack.kind === 'dialogue') {
        for (const dlg of pack.items as DialogueScenario[]) {
          for (const trn of dlg.turns) {
            for (const opt of trn.options) {
              list.push({
                id: opt.id,
                en: opt.textEn,
                so: opt.textSo,
                packTitleSo: dlg.titleSo,
                audioHash: opt.audioEnHash,
                soundTraps: opt.soundTraps || []
              });
            }
          }
        }
      }
    }
    return list;
  });

  const filtered = $derived.by(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((item) => {
      const matchesTrap = trapFilter === 'ALL' || item.soundTraps.includes(trapFilter);
      if (!matchesTrap) return false;
      if (!q) return true;
      return item.en.toLowerCase().includes(q) || item.so.toLowerCase().includes(q);
    });
  });
</script>

<div class="space-y-3">
  <div class="bg-white rounded-3xl p-4 border border-slate-200 shadow-xs space-y-3">
    <div>
      <h2 class="text-base font-bold text-slate-900">🔍 Jeebka Erayada & Codadka Adag</h2>
      <p class="text-xs text-slate-500">Ku raadi Af-Soomaali ama Ingiriisi ({allEntries.length} jumladood oo offline ah)</p>
    </div>

    <input
      type="search"
      bind:value={query}
      placeholder="Tusaale: fever, baska, shaqo, receipt..."
      class="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
    />

    <!-- Sound-Trap Filter Chips -->
    <div class="flex gap-1.5 overflow-x-auto pb-0.5">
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
          🎯 Tababar {t.replace('_', ' / ')}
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

  <!-- Results -->
  <div class="space-y-2">
    {#each filtered.slice(0, 40) as item (item.id)}
      <div class="bg-white rounded-2xl p-3.5 border border-slate-200 flex items-center justify-between gap-3">
        <div class="min-w-0">
          <p class="text-sm font-bold text-slate-900">{item.en}</p>
          <p class="text-xs text-teal-800 mt-0.5">{item.so}</p>
          <p class="text-[10px] text-slate-400 mt-1">{item.packTitleSo}</p>
        </div>

        {#if item.audioHash}
          <div class="flex gap-1.5 shrink-0">
            <button
              type="button"
              onclick={() => fsm.playNative(`/audio/${item.audioHash}`, 1.0)}
              class="px-2.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold"
              title="Dhageyso"
            >
              ▶
            </button>
            <button
              type="button"
              onclick={() => fsm.playNative(`/audio/${item.audioHash}`, 0.75)}
              class="px-2.5 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
              title="Si tartiib ah"
            >
              🐢
            </button>
          </div>
        {/if}
      </div>
    {/each}

    {#if filtered.length === 0}
      <div class="bg-white rounded-2xl p-6 text-center text-xs text-slate-500 border border-slate-200">
        Wax jumlad ah laguma helin "{query}". Eray kale isku day!
      </div>
    {/if}
  </div>
</div>
