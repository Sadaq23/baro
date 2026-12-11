<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    AlertTriangle,
    CheckCircle2,
    Eye,
    Gauge,
    Headphones,
    Mic,
    Play,
    RotateCcw,
    Sparkles,
    Square,
    Volume2
  } from '@lucide/svelte';
  import type { SoundTrap } from '../../core/storage/db';
  import { audioEngine, type DeliveryMetrics, type EngineState } from '../../core/audio/AudioEngine';
  import { saveVoiceVaultSample } from '../../core/audio/VoiceVault';
  import {
    createInitialTokens,
    getSpeechCapability,
    matchReciteReveal,
    startLiveRecite,
    type LiveReciteSession,
    type RevealToken,
    type SpeechCapability
  } from '../../core/speech/SpeechEngine';
  import { safeAudioUrl } from '../../core/security/sanitize';

  export interface GapChoice {
    id: string;
    labelEn: string;
    labelSo: string;
  }

  interface Props {
    itemId: string;
    promptSo: string;
    targetEn: string;
    audioEnFile?: string | null;
    audioSoFile?: string | null;
    soundTraps?: SoundTrap[];
    gapTemplateEn?: string;
    gapChoices?: GapChoice[];
    correctGapId?: string;
    onPassed?: (itemId: string, scorePct: number, isChallenge: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let {
    itemId,
    promptSo,
    targetEn,
    audioEnFile = null,
    audioSoFile = null,
    soundTraps = [],
    gapTemplateEn = '',
    gapChoices = [],
    correctGapId = '',
    onPassed
  }: Props = $props();

  let mode = $state<'LEARN' | 'RECITE'>('LEARN');
  let engineState = $state<EngineState>('IDLE');
  let micLevel = $state(0);
  let playProgress = $state(0);
  let hasRecording = $state(false);

  // Gap step (when gapChoices provided in RECITE mode)
  let gapSolved = $state(false);
  let chosenGapId = $state<string | null>(null);
  let gapHint = $state('');

  // Quran-style Recite-to-Reveal state
  let capability = $state<SpeechCapability>('FALLBACK_ONLY');
  let liveListening = $state(false);
  let liveSession: LiveReciteSession | null = null;
  let tokens = $state<RevealToken[]>([]);
  let scorePct = $state<number | null>(null);
  let delivery = $state<DeliveryMetrics | null>(null);
  let xpBadge = $state('');
  let statusError = $state('');

  const enUrl = $derived(safeAudioUrl(audioEnFile));
  const soUrl = $derived(safeAudioUrl(audioSoFile));
  const needsGap = $derived(mode === 'RECITE' && gapChoices.length > 0 && !gapSolved);
  const gapParts = $derived(gapTemplateEn ? gapTemplateEn.split('{slot}') : []);
  const correctGapLabel = $derived(gapChoices.find((c) => c.id === correctGapId)?.labelEn ?? '');

  const TRAP_TIPS: Record<SoundTrap, string> = {
    P_B: "Codka (P vs B): 'P' labada dibnood neef yar ku soo saar — ha dhihin B.",
    V_F: "Codka (V vs F): 'V' ilkaha sare dibinta hoose taabsii adigoo cod gariir leh leh.",
    TH: "Codka (TH): Caaradda carrabka ilkaha dhexdooda geli si tartiib ah."
  };

  async function stopLiveSpeech() {
    if (liveSession) {
      await liveSession.stop();
      liveSession = null;
    }
    liveListening = false;
  }

  // Subscribe cleanly to singleton AudioEngine
  const unsubAudio = audioEngine.subscribe(async (ev) => {
    if (ev.type === 'state') {
      engineState = ev.state;
      hasRecording = audioEngine.hasUserRecording();
    } else if (ev.type === 'level') {
      micLevel = ev.level;
    } else if (ev.type === 'playbackProgress') {
      playProgress = ev.progress;
    } else if (ev.type === 'recorded') {
      delivery = ev.metrics;
      hasRecording = true;
      await saveVoiceVaultSample(targetEn, ev.blob, ev.mimeType);

      if (mode === 'RECITE' && !needsGap && capability === 'FALLBACK_ONLY') {
        const est = ev.metrics.loudEnough && ev.metrics.steadyPace ? 88 : 55;
        await finalizeReciteScore(est);
      }
    }
  });

  onDestroy(() => {
    unsubAudio();
    stopLiveSpeech();
    audioEngine.stopAll();
  });

  $effect(() => {
    getSpeechCapability().then((c) => (capability = c));
  });

  $effect(() => {
    // Reset cleanly whenever item changes
    const _id = itemId;
    const _en = targetEn;
    stopLiveSpeech();
    audioEngine.stopAll();
    mode = 'LEARN';
    gapSolved = false;
    chosenGapId = null;
    gapHint = '';
    tokens = createInitialTokens(_en);
    scorePct = null;
    delivery = null;
    xpBadge = '';
    statusError = '';
  });

  async function finalizeReciteScore(pct: number) {
    scorePct = pct;
    if (pct >= 70 && onPassed) {
      const res = await onPassed(itemId, pct, true);
      xpBadge = `+${res.earnedXp} XP${res.isNewBest ? ' • Record Cusub!' : ''}`;
    } else if (pct < 70) {
      xpBadge = 'Hel 70%+ si aad XP u qaadato';
    }
  }

  function enterReciteChallenge() {
    stopLiveSpeech();
    audioEngine.stopAll();
    mode = 'RECITE';
    gapSolved = false;
    chosenGapId = null;
    gapHint = '';
    tokens = createInitialTokens(targetEn);
    scorePct = null;
    delivery = null;
    xpBadge = '';
    statusError = '';
  }

  function pickGap(choice: GapChoice) {
    chosenGapId = choice.id;
    if (choice.id === correctGapId) {
      gapSolved = true;
      gapHint = '';
    } else {
      gapSolved = false;
      gapHint = `Maya — "${choice.labelEn}" waa "${choice.labelSo}". Dooro kan saxda ah.`;
    }
  }

  function peekOneWord() {
    const idx = tokens.findIndex((t) => t.state !== 'UNLOCKED');
    if (idx === -1) return;
    tokens = tokens.map((t, i) => (i === idx ? { ...t, state: 'UNLOCKED', trapHint: undefined } : t));
  }

  async function toggleReciteSpeech() {
    statusError = '';
    if (liveListening) {
      await stopLiveSpeech();
      const total = Math.max(1, tokens.length);
      const unlocked = tokens.filter((t) => t.state === 'UNLOCKED').length;
      const flagged = tokens.filter((t) => t.state === 'FLAGGED_TRAP').length;
      await finalizeReciteScore(Math.round(((unlocked + flagged * 0.5) / total) * 100));
      return;
    }

    audioEngine.stopAll();
    xpBadge = '';
    scorePct = null;
    try {
      liveListening = true;
      liveSession = await startLiveRecite(
        capability,
        (matches) => {
          const res = matchReciteReveal(tokens, matches);
          tokens = res.tokens;
          scorePct = res.scorePct;
          if (tokens.every((t) => t.state === 'UNLOCKED')) {
            stopLiveSpeech().then(() => finalizeReciteScore(100));
          }
        },
        (err) => {
          liveListening = false;
          liveSession = null;
          if (err === 'CLOUD_BLOCKED') {
            capability = 'FALLBACK_ONLY';
            statusError = 'Biraawsarkan wuxuu xiray daruurta. Isticmaal "Duub Codkaaga" hoos.';
          } else if (err) {
            statusError = err;
          } else if (scorePct !== null) {
            finalizeReciteScore(scorePct);
          }
        }
      );
    } catch (e: any) {
      liveListening = false;
      if (e?.message === 'SPEECH_UNAVAILABLE') {
        capability = 'FALLBACK_ONLY';
      } else {
        statusError = e?.message || 'Cod-qabadku ma shaqeynayo.';
      }
    }
  }

  async function toggleMirrorRecord() {
    statusError = '';
    await stopLiveSpeech();
    if (engineState === 'RECORDING') {
      audioEngine.stopRecording();
    } else {
      try {
        await audioEngine.startRecording(12000);
      } catch {
        statusError = 'Fadlan ogolow makarafoonka (Microphone permission).';
      }
    }
  }
</script>

<div class="bg-white rounded-3xl border border-slate-200 shadow-xs p-4 space-y-4">
  <!-- Top Mode Switcher -->
  <div class="flex items-center justify-between gap-2">
    <span class="text-xs font-bold uppercase tracking-wide {mode === 'RECITE' ? 'text-amber-700' : 'text-teal-700'}">
      {mode === 'RECITE' ? 'Imtixaan • Ku Hadal si Erayadu u Furmaan' : 'Baro & Dhageyso'}
    </span>
    {#if mode === 'RECITE'}
      <button
        type="button"
        onclick={() => { stopLiveSpeech(); mode = 'LEARN'; }}
        class="text-xs font-bold text-slate-600 px-3 py-1 rounded-xl bg-slate-100 hover:bg-slate-200"
      >
        Ku Noqo
      </button>
    {/if}
  </div>

  <!-- Somali Prompt -->
  <div class="bg-slate-50 rounded-2xl p-4 border border-slate-200/80 space-y-2.5">
    <p class="text-lg font-extrabold text-slate-900 leading-snug">{promptSo}</p>

    {#if mode === 'LEARN'}
      <p class="text-base font-bold text-teal-800 leading-snug">{targetEn}</p>
      {#if soUrl}
        <button
          type="button"
          onclick={() => audioEngine.playUrl(soUrl, 1.0)}
          class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-teal-100/80 text-teal-900"
        >
          <Volume2 class="w-3.5 h-3.5" />
          <span>Maqal Soomaaliga</span>
        </button>
      {/if}
    {:else if needsGap}
      <!-- Step A: Fill-in-the-Gap -->
      <div class="bg-white rounded-xl p-3 border border-amber-200 space-y-2.5">
        <p class="text-sm font-bold text-slate-900">
          {#if gapParts.length === 2}
            {gapParts[0]}<span class="px-2.5 py-0.5 mx-1 rounded-md border-2 border-dashed border-amber-500 bg-amber-50 text-amber-900">______</span>{gapParts[1]}
          {:else}
            Dooro jawaabta saxda ah:
          {/if}
        </p>
        <div class="grid grid-cols-2 gap-2">
          {#each gapChoices as ch}
            <button
              type="button"
              onclick={() => pickGap(ch)}
              class="p-2.5 rounded-xl border text-left text-xs font-bold transition {chosenGapId === ch.id
                ? 'bg-rose-50 border-rose-400 text-rose-900'
                : 'bg-slate-50 border-slate-200 text-slate-900 hover:border-amber-500'}"
            >
              {ch.labelEn}
            </button>
          {/each}
        </div>
        {#if gapHint}<p class="text-xs font-semibold text-rose-700">{gapHint}</p>{/if}
      </div>
    {:else}
      <!-- Step B: Quran-Style Recite-to-Reveal Veiled Tokens -->
      <div class="bg-white rounded-xl p-3.5 border border-slate-200 space-y-3">
        {#if gapSolved && correctGapLabel}
          <p class="text-xs font-bold text-emerald-700">Sax: "{correctGapLabel}" — Hadda ku dhawaaq jumladda!</p>
        {/if}
        <div class="flex flex-wrap gap-1.5">
          {#each tokens as tok}
            {#if tok.state === 'UNLOCKED'}
              <span class="px-2.5 py-1 rounded-lg bg-emerald-100 text-emerald-950 text-sm font-bold border border-emerald-300 transition">
                {tok.display}
              </span>
            {:else if tok.state === 'FLAGGED_TRAP'}
              <span class="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 text-sm font-bold border border-amber-400 animate-pulse" title={tok.trapHint}>
                {tok.display.replace(/[a-zA-Z]/g, '•')} ({tok.trapHint?.replace('_', '/')})
              </span>
            {:else}
              <span class="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-400 text-sm font-bold select-none">
                {tok.display.replace(/[a-zA-Z]/g, '•')}
              </span>
            {/if}
          {/each}
        </div>

        <div class="flex items-center justify-between pt-1">
          <button type="button" onclick={peekOneWord} class="inline-flex items-center gap-1 text-xs font-bold text-amber-800 hover:underline">
            <Eye class="w-3.5 h-3.5" />
            <span>Hal Eray I Tus</span>
          </button>
          <button type="button" onclick={() => (tokens = createInitialTokens(targetEn))} class="inline-flex items-center gap-1 text-xs font-semibold text-slate-500">
            <RotateCcw class="w-3.5 h-3.5" />
            <span>Dib u Qari</span>
          </button>
        </div>
      </div>
    {/if}
  </div>

  <!-- Playback Progress Bar -->
  {#if engineState === 'PLAYING_NATIVE'}
    <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
      <div class="h-full bg-teal-600 transition-all duration-100" style="width: {Math.round(playProgress * 100)}%"></div>
    </div>
  {/if}

  <!-- Live Soundwave -->
  {#if engineState === 'RECORDING' || liveListening}
    <div class="bg-rose-50 border border-rose-200 rounded-2xl p-2.5 flex items-center justify-center gap-1.5 h-11">
      {#each [0.4, 0.7, 1.0, 0.85, 0.55, 0.9, 0.6] as w}
        <div
          class="w-2 bg-rose-500 rounded-full transition-all duration-75"
          style="height: {Math.max(6, Math.min(30, Math.round((liveListening ? 45 : micLevel) * w * 0.5)))}px"
        ></div>
      {/each}
      <span class="text-xs font-bold text-rose-700 ml-2">Waa lagu dhageysanayaa...</span>
    </div>
  {/if}

  <!-- Sound-Trap Tips (only when flagged or learning) -->
  {#if soundTraps.length > 0 && (mode === 'LEARN' || tokens.some((t) => t.state === 'FLAGGED_TRAP'))}
    <div class="bg-sky-50 border border-sky-100 rounded-xl p-2.5 space-y-1">
      {#each soundTraps as trap}
        <p class="text-xs text-sky-900 flex items-start gap-1.5">
          <AlertTriangle class="w-3.5 h-3.5 shrink-0 mt-0.5 text-sky-700" />
          <span>{TRAP_TIPS[trap]}</span>
        </p>
      {/each}
    </div>
  {/if}

  <!-- Result Banner -->
  {#if scorePct !== null}
    <div class="rounded-2xl p-3 border flex items-center justify-between gap-2 {scorePct >= 70 ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-amber-50 border-amber-200 text-amber-950'}">
      <span class="text-sm font-extrabold flex items-center gap-1.5">
        <CheckCircle2 class="w-4 h-4" />
        <span>{scorePct >= 70 ? `Waad Baastay! ${scorePct}%` : `Isku Day: ${scorePct}%`}</span>
      </span>
      {#if xpBadge}
        <span class="text-xs font-bold px-2.5 py-0.5 rounded-full bg-white text-teal-800">{xpBadge}</span>
      {/if}
    </div>
  {/if}

  {#if delivery && capability === 'FALLBACK_ONLY'}
    <p class="text-xs text-slate-600 px-1">
      {delivery.loudEnough ? `Cod cad (${delivery.durationSec}s)` : 'Codkaagu wuu yaraa hooseeyay — kor u dhawaaq.'}
    </p>
  {/if}

  {#if statusError}
    <p class="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-xl p-2.5">{statusError}</p>
  {/if}

  <!-- Clean Controls -->
  {#if mode === 'LEARN'}
    <div class="space-y-2">
      {#if enUrl}
        <div class="grid grid-cols-2 gap-2">
          <button type="button" onclick={() => audioEngine.playUrl(enUrl, 1.0)} class="py-2.5 px-3 rounded-2xl bg-slate-900 text-white text-sm font-semibold flex items-center justify-center gap-2">
            <Play class="w-4 h-4" />
            <span>Dhageyso</span>
          </button>
          <button type="button" onclick={() => audioEngine.playUrl(enUrl, 0.75)} class="py-2.5 px-3 rounded-2xl bg-slate-100 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2">
            <Gauge class="w-4 h-4" />
            <span>Tartiib (0.75x)</span>
          </button>
        </div>
      {/if}

      <div class="grid grid-cols-2 gap-2">
        <button type="button" onclick={toggleMirrorRecord} class="py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 {engineState === 'RECORDING' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-800'}">
          {#if engineState === 'RECORDING'}<Square class="w-3.5 h-3.5" />{:else}<Mic class="w-3.5 h-3.5" />{/if}
          <span>{engineState === 'RECORDING' ? 'Jooji' : 'Duub Codkaaga'}</span>
        </button>

        <button type="button" disabled={!hasRecording} onclick={() => audioEngine.playUserRecording()} class="py-2.5 px-3 rounded-2xl text-xs font-semibold border flex items-center justify-center gap-1.5 {hasRecording ? 'bg-teal-50 border-teal-200 text-teal-900' : 'bg-slate-50 text-slate-400'}">
          <Headphones class="w-3.5 h-3.5" />
          <span>Is-Maqal</span>
        </button>
      </div>

      <button type="button" onclick={enterReciteChallenge} class="w-full py-3.5 px-4 rounded-2xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 active:scale-95 transition">
        <Sparkles class="w-4 h-4" />
        <span>Imtixaan Gal (Ku Hadal & Fur Erayada)</span>
      </button>
    </div>
  {:else if !needsGap}
    <div class="space-y-2">
      {#if capability !== 'FALLBACK_ONLY'}
        <button
          type="button"
          onclick={toggleReciteSpeech}
          class="w-full py-3.5 px-4 rounded-2xl font-extrabold text-sm text-white flex items-center justify-center gap-2 transition {liveListening ? 'bg-rose-600 animate-pulse' : 'bg-teal-600 hover:bg-teal-700'}"
        >
          {#if liveListening}<Square class="w-4 h-4" />{:else}<Mic class="w-4 h-4" />{/if}
          <span>{liveListening ? 'Jooji Dhageysiga' : 'Ku Hadal si Erayadu u Furmaan'}</span>
        </button>
      {/if}

      <div class="grid grid-cols-2 gap-2">
        <button type="button" onclick={toggleMirrorRecord} class="py-2.5 px-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1.5 {engineState === 'RECORDING' ? 'bg-rose-600 text-white' : capability === 'FALLBACK_ONLY' ? 'bg-teal-600 text-white py-3.5 text-sm' : 'bg-slate-100 text-slate-800'}">
          <Mic class="w-3.5 h-3.5" />
          <span>{engineState === 'RECORDING' ? 'Jooji' : 'Duub & Hubi Codka'}</span>
        </button>
        <button type="button" disabled={!hasRecording} onclick={() => audioEngine.playUserRecording()} class="py-2.5 px-3 rounded-2xl text-xs font-semibold border flex items-center justify-center gap-1.5 {hasRecording ? 'bg-teal-50 border-teal-200 text-teal-900' : 'bg-slate-50 text-slate-400'}">
          <Headphones class="w-3.5 h-3.5" />
          <span>Is-Maqal</span>
        </button>
      </div>
    </div>
  {/if}
</div>
