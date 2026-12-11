<script lang="ts">
  import { ArrowLeft, CheckCircle2, Play, Search } from '@lucide/svelte';
  import { db, type SoundTrap, type StoredWordRow } from '../../core/storage/db';
  import { queryWordPool } from '../../core/storage/ContentRepository';
  import { audioEngine } from '../../core/audio/AudioEngine';
  import { safeAudioUrl } from '../../core/security/sanitize';
  import ReciteStudio from '../practice/ReciteStudio.svelte';

  interface Props {
    initialWord?: StoredWordRow | null;
    onPassed: (itemId: string, scorePct: number, isChallenge: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { initialWord = null, onPassed }: Props = $props();

  let rawQuery = $state('');
  let trapFilter = $state<'ALL' | 'P_B' | 'V_F' | 'TH'>('ALL');
  let results = $state<StoredWordRow[]>([]);
  let masteredIds = $state<Set<string>>(new Set());
  let selectedWord = $state<StoredWordRow | null>(null);
  let debounceTimer: number | null = null;

  const CAT_COLORS: Record<string, string> = {
    work: 'bg-sky-100 text-sky-800',
    clinic: 'bg-rose-100 text-rose-800',
    errands: 'bg-amber-100 text-amber-800',
    home: 'bg-emerald-100 text-emerald-800',
    time: 'bg-indigo-100 text-indigo-800',
    people: 'bg-purple-100 text-purple-800',
    general: 'bg-slate-100 text-slate-700'
  };

  const CAT_TEMPLATES: Record<string, [string, string]> = {
    work: ['Could you help me with {slot}?', 'Ma iga caawin kartaa {slot}?'],
    clinic: ['I need {slot} today.', 'Waxaan u baahanahay {slot} maanta.'],
    errands: ['Where can I find {slot}?', 'Xaggee ka heli karaa {slot}?'],
    home: ['Could you check {slot}?', 'Ma hubin kartaa {slot}?'],
    time: ['Can we meet {slot}?', 'Ma kulmi karnaa {slot}?'],
    people: ['Could I speak with {slot}?', 'Ma la hadli karaa {slot}?'],
    general: ['Could you explain {slot}?', 'Ma ii sharrixi kartaa {slot}?']
  };

  function decodeTraps(mask: number): SoundTrap[] {
    const out: SoundTrap[] = [];
    if (mask & 1) out.push('P_B');
    if (mask & 2) out.push('V_F');
    if (mask & 4) out.push('TH');
    return out;
  }

  async function refreshList() {
    results = await queryWordPool(rawQuery, trapFilter, 25);
    const prog = await db.progress.toArray();
    masteredIds = new Set(prog.map((p) => p.slotId));
  }

  $effect(() => {
    if (initialWord) selectedWord = initialWord;
  });

  $effect(() => {
    const _q = rawQuery;
    const _t = trapFilter;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = window.setTimeout(() => {
      refreshList();
    }, 150);
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
    };
  });

  const activeWordMeta = $derived.by(() => {
    if (!selectedWord) return null;
    const [tEn, tSo] = CAT_TEMPLATES[selectedWord.category] || CAT_TEMPLATES.general;
    const targetEn = selectedWord.customExample ? selectedWord.customExample[0] : tEn.replace('{slot}', selectedWord.wordEn);
    const promptSo = selectedWord.customExample ? selectedWord.customExample[1] : tSo.replace('{slot}', selectedWord.wordSo);
    return {
      targetEn,
      promptSo,
      templateEn: selectedWord.customExample ? '' : tEn,
      traps: decodeTraps(selectedWord.trapMask)
    };
  });
</script>

{#if selectedWord && activeWordMeta}
  <div class="space-y-3">
    <div class="flex items-center justify-between bg-white rounded-2xl px-3.5 py-2.5 border border-slate-200">
      <button
        type="button"
        onclick={() => { audioEngine.stopAll(); selectedWord = null; refreshList(); }}
        class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700"
      >
        <ArrowLeft class="w-4 h-4" />
        <span>Ku noqo Erayada</span>
      </button>
      <span class="text-[11px] font-bold uppercase px-2.5 py-0.5 rounded-full {CAT_COLORS[selectedWord.category] || CAT_COLORS.general}">
        {selectedWord.category}
      </span>
    </div>

    <div class="bg-white rounded-2xl p-3.5 border border-slate-200 flex items-center justify-between gap-3">
      <div>
        <h2 class="text-xl font-extrabold text-slate-900">{selectedWord.wordEn}</h2>
        <p class="text-sm font-semibold text-teal-800">{selectedWord.wordSo}</p>
      </div>
      <button
        type="button"
        onclick={() => {
          const url = safeAudioUrl(selectedWord?.audioHash);
          if (url) audioEngine.playUrl(url, 1.0);
        }}
        class="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5"
      >
        <Play class="w-3.5 h-3.5" />
        <span>Erayga</span>
      </button>
    </div>

    <ReciteStudio
      itemId={selectedWord.id}
      promptSo={activeWordMeta.promptSo}
      targetEn={activeWordMeta.targetEn}
      audioEnFile={selectedWord.audioHash}
      soundTraps={activeWordMeta.traps}
      gapTemplateEn={activeWordMeta.templateEn}
      gapChoices={results.slice(0, 4).some((r) => r.id === selectedWord?.id)
        ? results.slice(0, 4).map((r) => ({ id: r.id, labelEn: r.wordEn, labelSo: r.wordSo }))
        : [selectedWord, ...results.slice(0, 3)].map((r) => ({ id: r.id, labelEn: r.wordEn, labelSo: r.wordSo }))}
      correctGapId={selectedWord.id}
      {onPassed}
    />
  </div>
{:else}
  <div class="space-y-3">
    <div class="bg-white rounded-3xl p-4 border border-slate-200 space-y-3">
      <div class="relative">
        <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
        <input
          type="search"
          bind:value={rawQuery}
          placeholder="Raadi eray (Ingiriisi ama Soomaali)..."
          class="w-full pl-10 pr-3.5 py-2.5 rounded-2xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
        />
      </div>

      <div class="flex gap-1.5 flex-wrap">
        {#each ['ALL', 'P_B', 'V_F', 'TH'] as f}
          <button
            type="button"
            onclick={() => (trapFilter = f as 'ALL' | 'P_B' | 'V_F' | 'TH')}
            class="px-3 py-1 rounded-full text-xs font-bold border transition {trapFilter === f
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-slate-50 text-slate-700 border-slate-200'}"
          >
            {f === 'ALL' ? 'Dhammaan' : `Codka ${f.replace('_', '/')}`}
          </button>
        {/each}
      </div>
    </div>

    <div class="space-y-2">
      {#each results as w (w.id)}
        <div class="bg-white rounded-2xl p-3 border border-slate-200 flex items-center justify-between gap-2.5">
          <button
            type="button"
            onclick={() => { audioEngine.stopAll(); selectedWord = w; }}
            class="flex items-center gap-3 min-w-0 flex-1 text-left"
          >
            <span class="px-2 py-1 rounded-lg text-[10px] font-extrabold uppercase shrink-0 {CAT_COLORS[w.category] || CAT_COLORS.general}">
              {w.category.slice(0, 4)}
            </span>
            <div class="min-w-0">
              <div class="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                <span class="truncate">{w.wordEn}</span>
                {#if masteredIds.has(w.id)}
                  <CheckCircle2 class="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                {/if}
              </div>
              <div class="text-xs text-slate-500 truncate">{w.wordSo}</div>
            </div>
          </button>

          <button
            type="button"
            onclick={() => {
              const url = safeAudioUrl(w.audioHash);
              if (url) audioEngine.playUrl(url, 1.0);
            }}
            class="p-2 rounded-xl bg-slate-100 text-slate-800 shrink-0"
            title="Dhageyso"
          >
            <Play class="w-3.5 h-3.5" />
          </button>
        </div>
      {/each}

      {#if results.length === 0}
        <p class="bg-white rounded-2xl p-6 text-center text-xs text-slate-500 border border-slate-200">
          Erayga "{rawQuery}" lama helin.
        </p>
      {/if}
    </div>
  </div>
{/if}
