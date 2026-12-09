<script lang="ts">
  import type { SentenceFrame, SlotOption } from '../../core/storage/db';
  import type { AudioSessionFSM, AudioState, DeliveryMetrics } from '../../core/audio/AudioSessionFSM';
  import { evaluateSpeech, type WordFeedback } from '../../core/speech/PhraseMatcher';
  import { detectSpeechMode, isCloudBlockedError, listenOnce, type SpeechMode } from '../../core/speech/SpeechCheck';
  import { logLocalError } from '../../core/diagnostics/ErrorRingBuffer';

  interface Props {
    frame: SentenceFrame;
    packFrames?: SentenceFrame[];
    initialSlotIdx?: number;
    fsm: AudioSessionFSM;
    audioState: AudioState;
    onScoreRecorded?: (
      slotId: string,
      scorePct: number,
      isTestMode: boolean,
      passed: boolean
    ) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { frame, packFrames = [], initialSlotIdx = 0, fsm, audioState, onScoreRecorded }: Props = $props();

  let selectedIdx = $state(0);
  let mode = $state<'LEARN' | 'TEST'>('LEARN');
  let showBridge = $state(false);
  let speechMode = $state<SpeechMode>('UNSUPPORTED');
  let checkingSpeech = $state(false);

  let gapChoices = $state<SlotOption[]>([]);
  let chosenGapId = $state<string | null>(null);
  let gapSolved = $state(false);
  let gapHint = $state('');
  let testPassed = $state(false);

  let micLevel = $state(0);
  let deliveryCoach = $state<DeliveryMetrics | null>(null);
  let feedback = $state<WordFeedback[] | null>(null);
  let scorePct = $state<number | null>(null);
  let xpBanner = $state('');
  let speechError = $state('');

  const activeSlot = $derived(frame.slots[selectedIdx] ?? frame.slots[0]);
  const hasRecording = $derived(audioState !== 'RECORDING' && fsm.hasUserRecording());
  const sentenceParts = $derived(frame.templateEn.split('{slot}'));

  const TRAP_TIPS: Record<'P_B' | 'V_F' | 'TH', string> = {
    P_B: "Codka (P vs B): 'P' labada dibnood neef yar ku soo saar (ha dhihin B).",
    V_F: "Codka (V vs F): 'V' ilkaha sare dibinta hoose taabsii adigoo cod gariir leh leh.",
    TH: "Codka (TH): Caaradda carrabka ilkaha dhexdooda geli si tartiib ah."
  };

  function buildGapChoices(target: SlotOption): SlotOption[] {
    const sameFrameOthers = frame.slots.filter((s) => s.id !== target.id);
    const otherFrameSlots = packFrames.filter((f) => f.id !== frame.id).flatMap((f) => f.slots);

    const distractors: SlotOption[] = [];
    if (sameFrameOthers.length > 0) {
      distractors.push(sameFrameOthers[Math.floor(Math.random() * sameFrameOthers.length)]);
    }
    const shuffledOthers = [...otherFrameSlots].sort(() => Math.random() - 0.5);
    for (const cand of shuffledOthers) {
      if (distractors.length >= 3) break;
      if (!distractors.some((d) => d.id === cand.id) && cand.wordEn !== target.wordEn) {
        distractors.push(cand);
      }
    }
    return [target, ...distractors].sort(() => Math.random() - 0.5);
  }

  function startTestMode() {
    fsm.stopAll();
    mode = 'TEST';
    chosenGapId = null;
    gapSolved = false;
    gapHint = '';
    testPassed = false;
    feedback = null;
    scorePct = null;
    deliveryCoach = null;
    xpBanner = '';
    speechError = '';
    gapChoices = buildGapChoices(activeSlot);
  }

  function backToLearn() {
    fsm.stopAll();
    mode = 'LEARN';
    testPassed = false;
    feedback = null;
    scorePct = null;
    deliveryCoach = null;
    xpBanner = '';
    speechError = '';
  }

  function pickGapOption(opt: SlotOption) {
    chosenGapId = opt.id;
    if (opt.id === activeSlot.id) {
      gapSolved = true;
      gapHint = '';
    } else {
      gapSolved = false;
      gapHint = `Maya — "${opt.wordEn}" micnaheedu waa "${opt.wordSo}". Dooro erayga saxda ah!`;
    }
  }

  $effect(() => {
    selectedIdx = initialSlotIdx;
  });

  $effect(() => {
    const _id = frame.id;
    const _slot = selectedIdx;
    mode = 'LEARN';
    chosenGapId = null;
    gapSolved = false;
    gapHint = '';
    testPassed = false;
    feedback = null;
    scorePct = null;
    deliveryCoach = null;
    xpBanner = '';
    speechError = '';
  });

  async function finalizeAttempt(pct: number) {
    scorePct = pct;
    if (mode !== 'TEST' || !gapSolved) {
      xpBanner = '';
      return;
    }
    const passed = pct >= 70;
    testPassed = passed;
    if (onScoreRecorded) {
      const res = await onScoreRecorded(activeSlot.id, pct, true, passed);
      xpBanner = passed ? `+${res.earnedXp} XP${res.isNewBest ? ' 🏆 Record Cusub!' : ''}` : '0 XP (Hel 70%+)';
    }
  }

  $effect(() => {
    detectSpeechMode().then((m) => (speechMode = m));
    fsm.onLevelChange = (lvl) => (micLevel = lvl);
    fsm.onDeliveryMeasured = async (metrics) => {
      deliveryCoach = metrics;
      const estimatedPct = metrics.loudEnough && metrics.steadyPace ? 88 : 55;
      await finalizeAttempt(estimatedPct);
    };
  });

  async function playUrl(url: string, rate: 1.0 | 0.75) {
    speechError = '';
    try {
      await fsm.playNative(url, rate);
    } catch (e) {
      logLocalError('LessonCard.playUrl', e);
      speechError = 'Codka lama shidi karin. Hubi internet-ka ama offline kaydi.';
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
      } catch (e) {
        logLocalError('LessonCard.toggleRecord', e);
        speechError = 'Fadlan u ogolow makarafoonka biraawsarka.';
      }
    }
  }

  async function runActiveCoachCheck() {
    speechError = '';
    feedback = null;
    scorePct = null;
    xpBanner = '';
    checkingSpeech = true;
    fsm.stopAll();

    try {
      const alts = await listenOnce(speechMode);
      const res = evaluateSpeech(activeSlot.fullSentenceEn, alts);
      feedback = res;
      const points = res.reduce(
        (sum, w) => sum + (w.status === 'MATCH' ? 1 : w.status === 'PHONETIC_CLOSE' ? 0.6 : 0),
        0
      );
      const pct = Math.round((points / Math.max(1, res.length)) * 100);
      await finalizeAttempt(pct);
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
</script>

<div class="bg-white rounded-3xl shadow-sm border border-slate-200 p-4 space-y-3.5">
  <!-- Header -->
  <div class="flex items-center justify-between gap-2">
    <div class="flex items-center gap-2.5">
      <img src="/{frame.sceneSvg}" alt="" class="w-10 h-10 shrink-0" />
      <div>
        <span class="text-[11px] font-extrabold uppercase tracking-wide {mode === 'TEST' ? 'text-amber-700' : 'text-teal-700'}">
          {mode === 'TEST' ? '🎯 Imtixaan Rasmi ah (Hel 2× XP)' : '📖 Baro & Ku Celi'}
        </span>
        <p class="text-xs text-slate-500">
          {mode === 'TEST' ? 'Buuxi meesha bannaan, kadibna ku hadal' : 'Dhageyso oo ku celi kahor imtixaanka'}
        </p>
      </div>
    </div>

    {#if mode === 'TEST'}
      <button
        type="button"
        onclick={backToLearn}
        class="shrink-0 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"
      >
        ← Ku Noqo Barashada
      </button>
    {/if}
  </div>

  {#if mode === 'LEARN'}
    <!-- PHASE 1: LEARN MODE -->
    <div class="bg-slate-50 rounded-2xl p-3.5 border border-slate-200/80 space-y-2">
      <p class="text-lg sm:text-xl font-extrabold text-slate-900 leading-snug">
        {#if sentenceParts.length === 2}
          {sentenceParts[0]}<span class="text-teal-700 underline decoration-teal-400 decoration-2 underline-offset-4">{activeSlot.wordEn}</span>{sentenceParts[1]}
        {:else}
          {activeSlot.fullSentenceEn}
        {/if}
      </p>
      <p class="text-sm sm:text-base text-teal-800 font-semibold">
        {activeSlot.fullSentenceSo}
      </p>

      <div class="flex flex-wrap items-center gap-2 pt-1">
        {#if activeSlot.audioSoHash}
          <button
            type="button"
            onclick={() => playUrl(`/audio/${activeSlot.audioSoHash}`, 1.0)}
            class="text-xs px-3 py-1 rounded-full bg-teal-50 text-teal-800 font-semibold"
          >
            🇸🇴 Maqal Soomaaliga
          </button>
        {/if}

        <button
          type="button"
          onclick={() => (showBridge = !showBridge)}
          class="text-xs px-3 py-1 rounded-full bg-white border border-slate-200 text-slate-700 font-semibold"
        >
          💡 {showBridge ? 'Qari Talo' : 'Sida loo dhaho'}
        </button>
      </div>

      {#if showBridge}
        <p class="text-xs text-slate-700 bg-amber-50/80 rounded-xl p-2.5 border border-amber-100">
          {frame.grammarBridgeSo}
        </p>
      {/if}
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
      {#each frame.slots as slot, i}
        <button
          type="button"
          onclick={() => { selectedIdx = i; fsm.stopAll(); }}
          class="flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition {i === selectedIdx
            ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600'
            : 'border-slate-200 bg-white hover:bg-slate-50'}"
        >
          <img src="/{slot.svgAsset}" alt="" class="w-8 h-8 shrink-0" />
          <div class="min-w-0 leading-tight">
            <div class="text-xs font-bold text-slate-900 break-words">{slot.wordEn}</div>
            <div class="text-[11px] text-slate-500 break-words mt-0.5">{slot.wordSo}</div>
          </div>
        </button>
      {/each}
    </div>

    {#if activeSlot.soundTraps && activeSlot.soundTraps.length > 0}
      <div class="bg-sky-50 border border-sky-100 rounded-xl p-2.5 space-y-0.5">
        {#each activeSlot.soundTraps as trap}
          <p class="text-xs text-sky-900">{TRAP_TIPS[trap]}</p>
        {/each}
      </div>
    {/if}
  {:else}
    <!-- PHASE 2: REAL FILL-IN-THE-GAP + SPEAK TEST -->
    <div class="bg-amber-50/60 rounded-2xl p-4 border border-amber-200 space-y-3">
      <div>
        <p class="text-[11px] font-bold uppercase text-amber-800">Ujeeddada Soomaaliga:</p>
        <p class="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5">
          {activeSlot.fullSentenceSo}
        </p>
      </div>

      <div class="bg-white rounded-xl p-3 border border-amber-200/80">
        <p class="text-base sm:text-lg font-bold text-slate-900 leading-relaxed">
          {#if sentenceParts.length === 2}
            {sentenceParts[0]}<span
              class="inline-block px-3 py-0.5 mx-1 rounded-lg border-2 font-extrabold {gapSolved
                ? 'bg-emerald-100 border-emerald-500 text-emerald-900'
                : 'bg-amber-100 border-dashed border-amber-500 text-amber-900'}"
            >
              {gapSolved ? activeSlot.wordEn : '________'}
            </span>{sentenceParts[1]}
          {:else}
            {gapSolved ? activeSlot.fullSentenceEn : '________'}
          {/if}
        </p>
      </div>

      {#if !gapSolved}
        <div class="space-y-2">
          <p class="text-xs font-bold text-slate-700">1. Dooro erayga ku habboon meesha bannaan:</p>
          <div class="grid grid-cols-2 gap-2">
            {#each gapChoices as choice}
              <button
                type="button"
                onclick={() => pickGapOption(choice)}
                class="p-2.5 rounded-xl border text-left text-xs font-bold transition active:scale-95 {chosenGapId === choice.id
                  ? 'bg-rose-50 border-rose-400 text-rose-900'
                  : 'bg-white border-slate-200 text-slate-900 hover:border-amber-500'}"
              >
                {choice.wordEn}
              </button>
            {/each}
          </div>
          {#if gapHint}
            <p class="text-xs font-semibold text-rose-700">{gapHint}</p>
          {/if}
        </div>
      {:else}
        <p class="text-xs font-extrabold text-emerald-800">
          ✅ Sax! Hadda ku hadal jumladda (70%+ hel) si aad u baasto oo XP u qaadato!
        </p>
      {/if}
    </div>
  {/if}

  <!-- Live Soundwave Meter -->
  {#if audioState === 'RECORDING'}
    <div class="bg-rose-50 border border-rose-200 rounded-2xl p-2.5 flex items-center justify-center gap-1.5 h-11">
      {#each [0.4, 0.7, 1.0, 0.85, 0.55, 0.9, 0.6] as weight}
        <div
          class="w-2 bg-rose-500 rounded-full transition-all duration-75"
          style="height: {Math.max(6, Math.min(30, Math.round(micLevel * weight * 0.45)))}px"
        ></div>
      {/each}
      <span class="text-xs font-bold text-rose-700 ml-2">Waa la duubayaa...</span>
    </div>
  {/if}

  <!-- Active Score & Coaching Result -->
  {#if scorePct !== null}
    <div class="rounded-2xl p-3 border space-y-1.5 {scorePct >= 70
      ? 'bg-emerald-50 border-emerald-200'
      : 'bg-amber-50 border-amber-200'}">
      <div class="flex items-center justify-between">
        <span class="text-sm font-extrabold {scorePct >= 70 ? 'text-emerald-900' : 'text-amber-900'}">
          {#if mode === 'TEST'}
            {scorePct >= 70 ? `🎉 Waad Baastay! ${scorePct}%` : `💪 Mar Kale Isku Day: ${scorePct}%`}
          {:else}
            {scorePct >= 70 ? `🎯 Tababar Wanaagsan: ${scorePct}%` : `💪 Codka Kor U Qaad: ${scorePct}%`}
          {/if}
        </span>
        {#if xpBanner}
          <span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white text-teal-800 shadow-xs">
            {xpBanner}
          </span>
        {/if}
      </div>

      {#if feedback}
        <div class="flex flex-wrap gap-1.5">
          {#each feedback as item}
            <span
              class="px-2 py-0.5 rounded-lg text-xs font-semibold {item.status === 'MATCH'
                ? 'bg-emerald-200/80 text-emerald-950'
                : item.status === 'PHONETIC_CLOSE'
                ? 'bg-amber-200/80 text-amber-950'
                : 'bg-orange-200/80 text-orange-950'}"
            >
              {item.word}
            </span>
          {/each}
        </div>
      {/if}

      {#if deliveryCoach}
        <p class="text-xs {scorePct >= 70 ? 'text-emerald-800' : 'text-amber-900'}">
          {#if !deliveryCoach.loudEnough}
            🔊 Codkaagu wuu yaraa hooseeyay — si geesinimo leh kor ugu dhawaaq!
          {:else if !deliveryCoach.steadyPace}
            ⏱ Hakad yar ayaa ku jiray ({deliveryCoach.durationSec}s) — mar kale isku xir jumladda.
          {:else}
            ✅ Cod cad oo deggan ({deliveryCoach.durationSec}s)!
          {/if}
        </p>
      {/if}
    </div>
  {/if}

  {#if speechError}
    <p class="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-xl p-2.5">{speechError}</p>
  {/if}

  <!-- Action Controls -->
  {#if mode === 'LEARN' || gapSolved}
    <div class="space-y-2">
      {#if mode === 'LEARN'}
        <div class="grid grid-cols-2 gap-2">
          <button
            type="button"
            onclick={() => playUrl(`/audio/${activeSlot.audioEnHash}`, 1.0)}
            class="py-2.5 px-3 rounded-2xl bg-slate-900 text-white font-semibold text-sm active:scale-95 transition"
          >
            {audioState === 'PLAYING_NATIVE' ? '🔊 Dhageyso...' : '▶ Dhageyso'}
          </button>
          <button
            type="button"
            onclick={() => playUrl(`/audio/${activeSlot.audioEnHash}`, 0.75)}
            class="py-2.5 px-3 rounded-2xl bg-slate-100 text-slate-800 font-semibold text-sm active:scale-95 transition"
          >
            🐢 Tartiib (0.75x)
          </button>
        </div>
      {/if}

      {#if speechMode !== 'UNSUPPORTED'}
        <button
          type="button"
          disabled={checkingSpeech}
          onclick={runActiveCoachCheck}
          class="w-full py-3 px-4 rounded-2xl font-extrabold text-sm text-white bg-teal-600 hover:bg-teal-700 active:scale-95 transition shadow-xs"
        >
          {checkingSpeech ? '🎙 Hadal hadda...' : '🎙 Hadal & Hubi Erayada'}
        </button>
      {/if}

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          onclick={toggleRecord}
          class="py-2.5 px-3 rounded-2xl font-bold text-xs transition active:scale-95 {audioState === 'RECORDING'
            ? 'bg-rose-600 text-white animate-pulse'
            : speechMode === 'UNSUPPORTED'
            ? 'bg-teal-600 text-white py-3 text-sm'
            : 'bg-slate-100 text-slate-800 hover:bg-slate-200'}"
        >
          {audioState === 'RECORDING' ? '⏹ Jooji Duubista' : '🎙 Duub & Hubi Codka'}
        </button>

        <button
          type="button"
          disabled={!hasRecording}
          onclick={() => fsm.playUserRecording()}
          class="py-2.5 px-3 rounded-2xl font-semibold text-xs border transition {hasRecording
            ? 'bg-teal-50 border-teal-200 text-teal-900 active:scale-95'
            : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'}"
        >
          {audioState === 'PLAYING_USER' ? '🔊 Codkaaga...' : '🎧 Is-Maqal'}
        </button>
      </div>

      <!-- BIG PROMINENT NEXT STEP: TAKE THE TEST TO EARN XP! -->
      {#if mode === 'LEARN'}
        <button
          type="button"
          onclick={startTestMode}
          class="w-full py-3.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-sm shadow-xs active:scale-95 transition"
        >
          🎯 Imtixaan Gal si aad XP u Hesho →
        </button>
      {/if}
    </div>
  {/if}
</div>
