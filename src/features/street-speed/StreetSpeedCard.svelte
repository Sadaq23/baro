<script lang="ts">
  import type { StreetSpeedItem } from '../../core/storage/db';
  import type { AudioSessionFSM } from '../../core/audio/AudioSessionFSM';

  interface Props {
    item: StreetSpeedItem;
    fsm: AudioSessionFSM;
    onScoreRecorded?: (itemId: string, scorePct: number, isTest: boolean, passed: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { item, fsm, onScoreRecorded }: Props = $props();

  let picked = $state<string | null>(null);
  let quizResult = $state('');

  const options = $derived([item.exampleEn, item.distractorEn].sort());

  $effect(() => {
    const _id = item.id;
    picked = null;
    quizResult = '';
  });

  async function answerQuiz(choice: string) {
    picked = choice;
    if (choice === item.exampleEn) {
      let xp = '';
      if (onScoreRecorded) {
        const res = await onScoreRecorded(item.id, 95, true, true);
        xp = `+${res.earnedXp} XP`;
      }
      quizResult = `🎉 Sax! Waad maqashay hadalka dhaqsaha leh! ${xp}`;
    } else {
      quizResult = '💪 Mar kale dhageyso xawaaraha 1.15x oo isku day.';
    }
  }
</script>

<div class="bg-white rounded-3xl shadow-sm border border-slate-200 p-4 space-y-4">
  <div>
    <span class="text-[11px] font-extrabold uppercase text-indigo-700">⚡ Hadalka Dhaqsaha leh (Street Speed)</span>
    <div class="flex items-baseline gap-2 mt-1">
      <span class="text-2xl font-extrabold text-indigo-900">"{item.streetPhrase}"</span>
      <span class="text-sm font-semibold text-slate-500">= "{item.bookPhrase}"</span>
    </div>
  </div>

  <div class="bg-slate-50 rounded-2xl p-3.5 border border-slate-200 space-y-2">
    <p class="text-base font-extrabold text-slate-900">{item.exampleEn}</p>
    <p class="text-sm font-semibold text-teal-800">{item.exampleSo}</p>
    <p class="text-xs text-slate-700 bg-indigo-50 border border-indigo-100 rounded-xl p-2.5">{item.tipSo}</p>
  </div>

  <div class="grid grid-cols-2 gap-2">
    <button type="button" onclick={() => fsm.playNative(`/audio/${item.audioBookHash}`, 0.75)} class="py-2.5 px-3 rounded-2xl bg-slate-100 text-slate-800 text-xs font-bold">
      🐢 Tartiib (0.75x)
    </button>
    <button type="button" onclick={() => fsm.playNative(`/audio/${item.audioBookHash}`, 1.2)} class="py-2.5 px-3 rounded-2xl bg-indigo-600 text-white text-xs font-extrabold">
      ⚡ Xawaaraha Dhabta ah (1.2x)
    </button>
  </div>

  <!-- Ear Check -->
  <div class="bg-amber-50/70 rounded-2xl p-3.5 border border-amber-200 space-y-2">
    <p class="text-xs font-bold text-amber-950">🎯 Imtixaanka Dhegaha: Dhageyso 1.2x kadibna dooro jumladda aad maqashay:</p>
    <div class="space-y-1.5">
      {#each options as opt}
        <button
          type="button"
          onclick={() => answerQuiz(opt)}
          class="w-full p-2.5 rounded-xl border text-left text-xs font-bold transition {picked === opt
            ? opt === item.exampleEn
              ? 'bg-emerald-100 border-emerald-500 text-emerald-950'
              : 'bg-rose-50 border-rose-400 text-rose-900'
            : 'bg-white border-slate-200 text-slate-900'}"
        >
          {opt}
        </button>
      {/each}
    </div>
    {#if quizResult}
      <p class="text-xs font-bold text-slate-900">{quizResult}</p>
    {/if}
  </div>
</div>
