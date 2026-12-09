<script lang="ts">
  import type { PoolWord } from '../../core/storage/WordPoolStore';
  import type { AudioSessionFSM, AudioState, DeliveryMetrics } from '../../core/audio/AudioSessionFSM';
  import { evaluateSpeech, type WordFeedback } from '../../core/speech/PhraseMatcher';
  import { detectSpeechMode, isCloudBlockedError, listenOnce, type SpeechMode } from '../../core/speech/SpeechCheck';

  interface Props {
    word: PoolWord;
    pool: PoolWord[];
    fsm: AudioSessionFSM;
    audioState: AudioState;
    onBack: () => void;
    onScoreRecorded: (itemId: string, scorePct: number, isTest: boolean, passed: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { word, pool, fsm, audioState, onBack, onScoreRecorded }: Props = $props();

  let mode = $state<'LEARN' | 'TEST'>('LEARN');
  let gapSolved = $state(false);
  let chosenId = $state<string | null>(null);
  let gapHint = $state('');
  let choices = $state<PoolWord[]>([]);

  let speechMode = $state<SpeechMode>('UNSUPPORTED');
  let checkingSpeech = $state(false);
  let micLevel = $state(0);
  let scorePct = $state<number | null>(null);
  let xpBanner = $state('');
  let feedback = $state<WordFeedback[] | null>(null);
  let deliveryCoach = $state<DeliveryMetrics | null>(null);
  let speechError = $state('');

  const primarySentence = $derived(
    word.customExample
      ? { templateEn: word.exampleTemplates[0].templateEn, fullEn: word.customExample[0], fullSo: word.customExample[1], isCustom: true }
      : { ...word.exampleTemplates[0], isCustom: false }
  );

  const testTargetEn = $derived(primarySentence.isCustom ? word.exampleTemplates[0].fullEn : primarySentence.fullEn);
  const testTargetSo = $derived(primarySentence.isCustom ? word.exampleTemplates[0].fullSo : primarySentence.fullSo);
  const gapParts = $derived(word.exampleTemplates[0].templateEn.split('{slot}'));
  const hasRecording = $derived(audioState !== 'RECORDING' && fsm.hasUserRecording());

  const TRAP_TIPS: Record<'P_B' | 'V_F' | 'TH', string> = {
    P_B: "Codka (P vs B): 'P' labada dibnood neef yar ku soo saar (ha dhihin B).",
    V_F: "Codka (V vs F): 'V' ilkaha sare dibinta hoose taabsii adigoo cod gariir leh leh.",
    TH: "Codka (TH): Caaradda carrabka ilkaha dhexdooda geli si tartiib ah."
  };

  $effect(() => {
    const _id = word.id;
    mode = 'LEARN';
    gapSolved = false;
    chosenId = null;
    gapHint = '';
    scorePct = null;
    xpBanner = '';
    feedback = null;
    deliveryCoach = null;
    speechError = '';
  });

  async function finalizeAttempt(pct: number) {
    scorePct = pct;
    if (mode !== 'TEST' || !gapSolved) {
      xpBanner = '';
      return;
    }
    const passed = pct >= 70;
    const res = await onScoreRecorded(word.id, pct, true, passed);
    xpBanner = passed ? `+${res.earnedXp} XP${res.isNewBest ? ' 🏆 Cusub!' : ''}` : '0 XP (Hel 70%+)';
  }

  $effect(() => {
    detectSpeechMode().then((m) => (speechMode = m));
    fsm.onLevelChange = (l) => (micLevel = l);
    fsm.onDeliveryMeasured = async (m) => {
      deliveryCoach = m;
      await finalizeAttempt(m.loudEnough && m.steadyPace ? 88 : 55);
    };
  });

  function startTest() {
    fsm.stopAll();
    mode = 'TEST';
    gapSolved = false;
    chosenId = null;
    gapHint = '';
    scorePct = null;
    xpBanner = '';
    feedback = null;
    deliveryCoach = null;
    speechError = '';
    const others = pool.filter((p) => p.id !== word.id).sort(() => Math.random() - 0.5).slice(0, 3);
    choices = [word, ...others].sort(() => Math.random() - 0.5);
  }

  function pickGap(choice: PoolWord) {
    chosenId = choice.id;
    if (choice.id === word.id) {
      gapSolved = true;
      gapHint = '';
    } else {
      gapSolved = false;
      gapHint = `Maya — "${choice.wordEn}" waa "${choice.wordSo}". Mar kale dooro!`;
    }
  }

  async function runSpeechCheck() {
    speechError = '';
    feedback = null;
    scorePct = null;
    xpBanner = '';
    checkingSpeech = true;
    fsm.stopAll();
    try {
      const alts = await listenOnce(speechMode);
      const res = evaluateSpeech(testTargetEn, alts);
      feedback = res;
      const pts = res.reduce((s, w) => s + (w.status === 'MATCH' ? 1 : w.status === 'PHONETIC_CLOSE' ? 0.6 : 0), 0);
      await finalizeAttempt(Math.round((pts / Math.max(1, res.length)) * 100));
    } catch (e: any) {
      if (isCloudBlockedError(e)) {
        speechMode = 'UNSUPPORTED';
        speechError = 'Biraawsarkan wuxuu xiray aqoonsiga daruurta. Isticmaal "🎙 Duub & Hubi Codka".';
      } else {
        speechError = e?.message || 'Mar kale isku day.';
      }
    } finally {
      checkingSpeech = false;
    }
  }

  async function toggleRecord() {
    speechError = '';
    deliveryCoach = null;
    xpBanner = '';
    if (audioState === 'RECORDING') {
      fsm.stopRecording();
    } else {
      try {
        await fsm.startRecording();
      } catch {
        speechError = 'Fadlan u ogolow makarafoonka biraawsarka.';
      }
    }
  }
</script>

<div class="bg-white rounded-3xl shadow-sm border border-slate-200 p-4 space-y-4">
  <div class="flex items-center justify-between gap-2">
    <button type="button" onclick={() => { fsm.stopAll(); onBack(); }} class="text-xs font-bold text-slate-600 px-3 py-1.5 rounded-xl bg-slate-100">
      ← Erayada
    </button>
    <span class="text-[11px] font-bold uppercase px-2.5 py-1 rounded-full bg-teal-50 text-teal-800">
      {word.category}
    </span>
  </div>

  <!-- Word Hero -->
  <div class="flex items-center gap-3.5 bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
    <img src="/{word.svgAsset}" alt="" class="w-12 h-12 shrink-0" />
    <div class="min-w-0 flex-1">
      <h2 class="text-2xl font-extrabold text-slate-900 leading-tight">{word.wordEn}</h2>
      <p class="text-base font-semibold text-teal-800 mt-0.5">{word.wordSo}</p>
    </div>
    <div class="flex flex-col gap-1.5 shrink-0">
      <button type="button" onclick={() => fsm.playNative(`/audio/${word.audioHash}`, 1.0)} class="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold">
        ▶ Erayga
      </button>
      <button type="button" onclick={() => fsm.playNative(`/audio/${word.audioHash}`, 0.75)} class="px-3 py-1 rounded-xl bg-white border border-slate-200 text-slate-700 text-[11px] font-semibold">
        🐢 0.75x
      </button>
    </div>
  </div>

  {#if word.soundTraps.length > 0}
    <div class="bg-sky-50 border border-sky-100 rounded-xl p-2.5 space-y-0.5">
      {#each word.soundTraps as trap}
        <p class="text-xs text-sky-900">{TRAP_TIPS[trap]}</p>
      {/each}
    </div>
  {/if}

  {#if mode === 'LEARN'}
    <!-- Live Sentence Examples -->
    <div class="space-y-2">
      <p class="text-[11px] font-bold uppercase text-slate-500">Sida Jumladaha loogu isticmaalo:</p>
      {#if word.customExample}
        <div class="p-3 rounded-2xl border border-teal-200 bg-teal-50/40">
          <p class="text-sm font-bold text-slate-900">{word.customExample[0]}</p>
          <p class="text-xs text-teal-800 mt-0.5">{word.customExample[1]}</p>
        </div>
      {/if}
      {#each word.exampleTemplates as ex}
        <div class="p-3 rounded-2xl border border-slate-200 bg-white">
          <p class="text-sm font-bold text-slate-900">{ex.fullEn}</p>
          <p class="text-xs text-slate-600 mt-0.5">{ex.fullSo}</p>
        </div>
      {/each}
    </div>

    <button
      type="button"
      onclick={startTest}
      class="w-full py-3.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-sm shadow-xs active:scale-95 transition"
    >
      🎯 Imtixaan Eraygan (Hel 2× XP) →
    </button>
  {:else}
    <!-- Word Fill-in-the-Gap & Speak Test -->
    <div class="bg-amber-50/70 rounded-2xl p-4 border border-amber-200 space-y-3">
      <p class="text-base font-extrabold text-slate-900">{testTargetSo}</p>
      <div class="bg-white rounded-xl p-3 border border-amber-200">
        <p class="text-base font-bold text-slate-900">
          {gapParts[0]}<span class="inline-block px-2.5 py-0.5 mx-1 rounded-lg border-2 font-extrabold {gapSolved ? 'bg-emerald-100 border-emerald-500 text-emerald-900' : 'bg-amber-100 border-dashed border-amber-500 text-amber-900'}">{gapSolved ? word.wordEn : '______'}</span>{gapParts[1] ?? ''}
        </p>
      </div>

      {#if !gapSolved}
        <div class="grid grid-cols-2 gap-2">
          {#each choices as ch}
            <button
              type="button"
              onclick={() => pickGap(ch)}
              class="p-2.5 rounded-xl border text-left text-xs font-bold {chosenId === ch.id ? 'bg-rose-50 border-rose-400 text-rose-900' : 'bg-white border-slate-200 text-slate-900'}"
            >
              {ch.wordEn}
            </button>
          {/each}
        </div>
        {#if gapHint}<p class="text-xs font-semibold text-rose-700">{gapHint}</p>{/if}
      {:else}
        <p class="text-xs font-extrabold text-emerald-800">✅ Sax! Hadda ku hadal jumladda si aad XP u qaadato!</p>
      {/if}
    </div>
  {/if}

  {#if audioState === 'RECORDING'}
    <div class="bg-rose-50 border border-rose-200 rounded-2xl p-2.5 flex items-center justify-center gap-1.5 h-11">
      {#each [0.4, 0.7, 1.0, 0.85, 0.55, 0.9, 0.6] as weight}
        <div class="w-2 bg-rose-500 rounded-full transition-all duration-75" style="height: {Math.max(6, Math.min(30, Math.round(micLevel * weight * 0.45)))}px"></div>
      {/each}
      <span class="text-xs font-bold text-rose-700 ml-2">Waa la duubayaa...</span>
    </div>
  {/if}

  {#if scorePct !== null}
    <div class="rounded-2xl p-3 border space-y-1.5 {scorePct >= 70 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-200'}">
      <div class="flex items-center justify-between">
        <span class="text-sm font-extrabold">{scorePct >= 70 ? `🎉 Waad Baastay! ${scorePct}%` : `💪 Mar Kale: ${scorePct}%`}</span>
        {#if xpBanner}<span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white text-teal-800">{xpBanner}</span>{/if}
      </div>
      {#if feedback}
        <div class="flex flex-wrap gap-1.5">
          {#each feedback as item}
            <span class="px-2 py-0.5 rounded text-xs font-semibold {item.status === 'MATCH' ? 'bg-emerald-200 text-emerald-950' : item.status === 'PHONETIC_CLOSE' ? 'bg-amber-200 text-amber-950' : 'bg-orange-200 text-orange-950'}">{item.word}</span>
          {/each}
        </div>
      {/if}
      {#if deliveryCoach}
        <p class="text-xs">{deliveryCoach.loudEnough ? `✅ Cod cad (${deliveryCoach.durationSec}s)` : '🔊 Kor u qaad codka!'}</p>
      {/if}
    </div>
  {/if}

  {#if speechError}<p class="text-xs text-rose-700 bg-rose-50 rounded-xl p-2">{speechError}</p>{/if}

  {#if mode === 'TEST' && gapSolved}
    <div class="space-y-2">
      {#if speechMode !== 'UNSUPPORTED'}
        <button type="button" disabled={checkingSpeech} onclick={runSpeechCheck} class="w-full py-3 px-4 rounded-2xl font-extrabold text-sm text-white bg-teal-600">
          {checkingSpeech ? '🎙 Hadal hadda...' : '🎙 Hadal & Hubi Erayada'}
        </button>
      {/if}
      <div class="grid grid-cols-2 gap-2">
        <button type="button" onclick={toggleRecord} class="py-2.5 px-3 rounded-2xl font-bold text-xs {audioState === 'RECORDING' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-800'}">
          {audioState === 'RECORDING' ? '⏹ Jooji' : '🎙 Duub & Hubi Codka'}
        </button>
        <button type="button" disabled={!hasRecording} onclick={() => fsm.playUserRecording()} class="py-2.5 px-3 rounded-2xl font-semibold text-xs border {hasRecording ? 'bg-teal-50 border-teal-200 text-teal-900' : 'bg-slate-50 text-slate-400'}">
          🎧 Is-Maqal
        </button>
      </div>
    </div>
  {/if}
</div>
