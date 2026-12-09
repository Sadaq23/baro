<script lang="ts">
  import type { StarterItem } from '../../core/storage/db';
  import type { AudioSessionFSM, AudioState } from '../../core/audio/AudioSessionFSM';

  interface Props {
    item: StarterItem;
    fsm: AudioSessionFSM;
    audioState: AudioState;
    onScoreRecorded?: (itemId: string, scorePct: number, isTest: boolean, passed: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { item, fsm, audioState, onScoreRecorded }: Props = $props();
  let earnedMsg = $state('');
  const hasRecording = $derived(audioState !== 'RECORDING' && fsm.hasUserRecording());

  $effect(() => {
    const _id = item.id;
    earnedMsg = '';
    fsm.onDeliveryMeasured = async (m) => {
      if (m.loudEnough && onScoreRecorded) {
        const res = await onScoreRecorded(item.id, 90, false, true);
        earnedMsg = `+${res.earnedXp} XP ✅`;
      }
    };
  });

  async function toggleRec() {
    if (audioState === 'RECORDING') fsm.stopRecording();
    else await fsm.startRecording(8000);
  }
</script>

<div class="bg-white rounded-3xl shadow-sm border border-slate-200 p-4 space-y-4">
  <div class="flex items-center gap-3">
    <img src="/{item.svgAsset}" alt="" class="w-11 h-11 shrink-0" />
    <div>
      <span class="text-[11px] font-extrabold uppercase text-emerald-700">🌱 Bilowga (Zero English)</span>
      <h2 class="text-base font-extrabold text-slate-900">{item.titleSo}</h2>
    </div>
  </div>

  <div class="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2">
    <p class="text-xl font-extrabold text-slate-900">{item.phraseEn}</p>
    <p class="text-base font-semibold text-teal-800">{item.phraseSo}</p>
    <p class="text-xs text-slate-700 bg-amber-50 border border-amber-100 rounded-xl p-2.5 leading-relaxed">
      {item.tipSo}
    </p>

    {#if item.audioSoHash}
      <button
        type="button"
        onclick={() => fsm.playNative(`/audio/${item.audioSoHash}`, 1.0)}
        class="text-xs px-3 py-1.5 rounded-full bg-teal-100 text-teal-900 font-bold"
      >
        🇸🇴 Dhageyso Sharaxaadda Soomaaliga
      </button>
    {/if}
  </div>

  {#if earnedMsg}
    <div class="bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 text-center text-xs font-extrabold text-emerald-900">
      🎉 Waad ku celisay! {earnedMsg}
    </div>
  {/if}

  <div class="grid grid-cols-2 gap-2">
    <button type="button" onclick={() => fsm.playNative(`/audio/${item.audioEnHash}`, 1.0)} class="py-3 rounded-2xl bg-slate-900 text-white text-sm font-bold">
      ▶ Ingiriisiga
    </button>
    <button type="button" onclick={() => fsm.playNative(`/audio/${item.audioEnHash}`, 0.75)} class="py-3 rounded-2xl bg-slate-100 text-slate-800 text-sm font-bold">
      🐢 Tartiib (0.75x)
    </button>
  </div>

  <div class="grid grid-cols-2 gap-2">
    <button
      type="button"
      onclick={toggleRec}
      class="py-3 rounded-2xl text-sm font-extrabold text-white {audioState === 'RECORDING' ? 'bg-rose-600 animate-pulse' : 'bg-teal-600'}"
    >
      {audioState === 'RECORDING' ? '⏹ Jooji' : '🎙 Ku Celi'}
    </button>
    <button
      type="button"
      disabled={!hasRecording}
      onclick={() => fsm.playUserRecording()}
      class="py-3 rounded-2xl text-sm font-semibold border {hasRecording ? 'bg-teal-50 border-teal-200 text-teal-900' : 'bg-slate-50 text-slate-400'}"
    >
      🎧 Is-Maqal
    </button>
  </div>
</div>
