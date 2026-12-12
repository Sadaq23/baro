<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    CheckCircle2,
    Gauge,
    Headphones,
    Lightbulb,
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
    buildScramblePuzzle,
    isScrambleSolved,
    type ScrambleChunk,
    type ScramblePuzzle
  } from '../../core/practice/SentenceScramble';
  import { safeAudioUrl } from '../../core/security/sanitize';

  interface Props {
    itemId: string;
    promptSo: string;
    targetEn: string;
    audioEnFile?: string | null;
    audioSoFile?: string | null;
    tipSo?: string;
    soundTraps?: SoundTrap[];
    onPassed?: (
      itemId: string,
      scorePct: number,
      isChallenge: boolean
    ) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let {
    itemId,
    promptSo,
    targetEn,
    audioEnFile = null,
    audioSoFile = null,
    tipSo = '',
    soundTraps = [],
    onPassed
  }: Props = $props();

  let mode = $state<'LEARN' | 'TEST'>('LEARN');
  let showTip = $state(false);
  let engineState = $state<EngineState>('IDLE');
  let micLevel = $state(0);
  let playProgress = $state(0);
  let hasRecording = $state(false);

  // Scramble Test State
  let puzzle = $state<ScramblePuzzle>({ expectedChunks: [], shuffledChunks: [] });
  let pickedChunks = $state<ScrambleChunk[]>([]);
  let scrambleSolved = $state(false);
  let scrambleError = $state('');

  // Spoken Delivery Result
  let delivery = $state<DeliveryMetrics | null>(null);
  let scorePct = $state<number | null>(null);
  let xpBadge = $state('');
  let micError = $state('');

  const enUrl = $derived(safeAudioUrl(audioEnFile));
  const soUrl = $derived(safeAudioUrl(audioSoFile));
  const availableChunks = $derived(
    puzzle.shuffledChunks.filter((c) => !pickedChunks.some((p) => p.id === c.id))
  );

  const TRAP_TIPS: Record<SoundTrap, string> = {
    P_B: "Codka P vs B: 'P' labada dibnood neef yar ku soo saar — ha dhihin B.",
    V_F: "Codka V vs F: 'V' ilkaha sare dibinta hoose taabsii adigoo cod gariir leh leh.",
    TH: "Codka TH: Caaradda carrabka ilkaha dhexdooda geli si tartiib ah."
  };

  const unsub = audioEngine.subscribe(async (ev) => {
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

      if (mode === 'TEST' && scrambleSolved) {
        const passed = ev.metrics.loudEnough && ev.metrics.steadyPace;
        const pct = passed ? 92 : 60;
        scorePct = pct;
        if (passed && onPassed) {
          const res = await onPassed(itemId, pct, true);
          xpBadge = `+${res.earnedXp} XP${res.isNewBest ? ' • Record Cusub!' : ''}`;
        } else {
          xpBadge = '';
        }
      }
    }
  });

  onDestroy(() => {
    unsub();
    audioEngine.stopAll();
  });

  $effect(() => {
    const _id = itemId;
    const _en = targetEn;
    audioEngine.stopAll();
    mode = 'LEARN';
    showTip = false;
    pickedChunks = [];
    scrambleSolved = false;
    scrambleError = '';
    delivery = null;
    scorePct = null;
    xpBadge = '';
    micError = '';
    puzzle = buildScramblePuzzle(_en);
  });

  function enterTest() {
    audioEngine.stopAll();
    mode = 'TEST';
    puzzle = buildScramblePuzzle(targetEn);
    pickedChunks = [];
    scrambleSolved = false;
    scrambleError = '';
    delivery = null;
    scorePct = null;
    xpBadge = '';
    micError = '';
  }

  function tapChunk(chunk: ScrambleChunk) {
    if (scrambleSolved) return;
    scrambleError = '';
    const next = [...pickedChunks, chunk];
    pickedChunks = next;

    if (next.length === puzzle.expectedChunks.length) {
      if (isScrambleSolved(next, puzzle.expectedChunks)) {
        scrambleSolved = true;
      } else {
        scrambleError = 'Kala horreynta sax ma aha — taabo erayada si aad u saxdo.';
      }
    }
  }

  function removeChunk(id: string) {
    if (scrambleSolved) return;
    scrambleError = '';
    pickedChunks = pickedChunks.filter((c) => c.id !== id);
  }

  async function toggleRecord() {
    micError = '';
    if (engineState === 'RECORDING') {
      audioEngine.stopRecording();
    } else {
      try {
        await audioEngine.startRecording(12000);
      } catch {
        micError = 'Fadlan ogolow makarafoonka (Microphone permission).';
      }
    }
  }
</script>

<div class="bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-5">
  <!-- Minimal Mode Header -->
  <div class="flex items-center justify-between gap-2">
    <span class="text-xs font-bold uppercase tracking-wider {mode === 'TEST' ? 'text-amber-700' : 'text-teal-700'}">
      {mode === 'TEST' ? 'Imtixaan • Dhis & Ku Hadal' : 'Barasho'}
    </span>

    <div class="flex items-center gap-2">
      {#if tipSo || soundTraps.length > 0}
        <button
          type="button"
          onclick={() => (showTip = !showTip)}
          class="p-1.5 rounded-full transition {showTip ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}"
          title="Talo & Codka"
        >
          <Lightbulb class="w-4 h-4" />
        </button>
      {/if}

      {#if mode === 'TEST'}
        <button
          type="button"
          onclick={() => { audioEngine.stopAll(); mode = 'LEARN'; }}
          class="text-xs font-bold text-slate-600 px-3 py-1 rounded-xl bg-slate-100"
        >
          Ku Noqo
        </button>
      {/if}
    </div>
  </div>

  <!-- Collapsible Somali Tip & Sound Trap (Hidden by default for clean Apple-HIG whitespace!) -->
  {#if showTip && (tipSo || soundTraps.length > 0)}
    <div class="bg-amber-50/80 border border-amber-100 rounded-2xl p-3.5 space-y-1.5 text-xs text-slate-800 leading-relaxed">
      {#if tipSo}<p>{tipSo}</p>{/if}
      {#each soundTraps as trap}
        <p class="font-semibold text-amber-950">{TRAP_TIPS[trap]}</p>
      {/each}
    </div>
  {/if}

  {#if mode === 'LEARN'}
    <!-- PHASE 1: CALM LEARN VIEW -->
    <div class="space-y-3 py-1">
      <h2 class="text-[22px] font-extrabold text-slate-900 leading-snug tracking-tight">
        {targetEn}
      </h2>
      <p class="text-[15px] font-medium text-slate-600 leading-relaxed">
        {promptSo}
      </p>

      {#if soUrl}
        <button
          type="button"
          onclick={() => audioEngine.playUrl(soUrl, 1.0)}
          class="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full bg-slate-100 text-slate-700 hover:bg-slate-200"
        >
          <Volume2 class="w-3.5 h-3.5" />
          <span>Soomaali</span>
        </button>
      {/if}
    </div>

    {#if engineState === 'PLAYING_NATIVE'}
      <div class="w-full h-1 bg-slate-100 rounded-full overflow-hidden">
        <div class="h-full bg-teal-600 transition-all duration-100" style="width: {Math.round(playProgress * 100)}%"></div>
      </div>
    {/if}

    {#if engineState === 'RECORDING'}
      <div class="bg-rose-50 rounded-2xl p-3 flex items-center justify-center gap-1.5 h-11">
        {#each [0.4, 0.7, 1.0, 0.85, 0.55, 0.9, 0.6] as w}
          <div class="w-1.5 bg-rose-500 rounded-full transition-all duration-75" style="height: {Math.max(6, Math.min(28, Math.round(micLevel * w * 0.45)))}px"></div>
        {/each}
      </div>
    {/if}

    {#if micError}
      <p class="text-xs text-rose-700 bg-rose-50 rounded-xl p-2.5">{micError}</p>
    {/if}

    <!-- Clean Hierarchy: Quiet secondary pills + 1 Primary Hero Button -->
    <div class="space-y-2.5 pt-1">
      <div class="grid grid-cols-4 gap-2">
        {#if enUrl}
          <button type="button" onclick={() => audioEngine.playUrl(enUrl, 1.0)} class="py-2.5 rounded-2xl bg-slate-100 text-slate-900 text-xs font-bold flex flex-col items-center gap-1">
            <Play class="w-4 h-4" />
            <span>Maqal</span>
          </button>
          <button type="button" onclick={() => audioEngine.playUrl(enUrl, 0.75)} class="py-2.5 rounded-2xl bg-slate-100 text-slate-700 text-xs font-semibold flex flex-col items-center gap-1">
            <Gauge class="w-4 h-4" />
            <span>0.75x</span>
          </button>
        {/if}

        <button
          type="button"
          onclick={toggleRecord}
          class="py-2.5 rounded-2xl text-xs font-bold flex flex-col items-center gap-1 {engineState === 'RECORDING' ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-800'}"
        >
          {#if engineState === 'RECORDING'}<Square class="w-4 h-4" />{:else}<Mic class="w-4 h-4" />{/if}
          <span>{engineState === 'RECORDING' ? 'Jooji' : 'Duub'}</span>
        </button>

        <button
          type="button"
          disabled={!hasRecording}
          onclick={() => audioEngine.playUserRecording()}
          class="py-2.5 rounded-2xl text-xs font-semibold flex flex-col items-center gap-1 {hasRecording ? 'bg-teal-50 text-teal-900 border border-teal-200' : 'bg-slate-50 text-slate-300'}"
        >
          <Headphones class="w-4 h-4" />
          <span>Is-Maqal</span>
        </button>
      </div>

      <button
        type="button"
        onclick={enterTest}
        class="w-full py-3.5 px-4 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white font-extrabold text-sm flex items-center justify-center gap-2 active:scale-[0.99] transition"
      >
        <Sparkles class="w-4 h-4" />
        <span>Dhis & Ku Hadal (Hel XP)</span>
      </button>
    </div>
  {:else}
    <!-- PHASE 2: BUILD SENTENCE ORDER -> SPEAK TO PASS -->
    <div class="space-y-4">
      <div>
        <p class="text-xs font-semibold text-slate-500">Ujeeddada:</p>
        <p class="text-lg font-extrabold text-slate-900 mt-0.5">{promptSo}</p>
      </div>

      <!-- Assembled Sentence Box -->
      <div class="min-h-16 rounded-2xl p-3 border-2 transition flex flex-wrap gap-1.5 items-center {scrambleSolved
        ? 'bg-emerald-50 border-emerald-400'
        : scrambleError
        ? 'bg-rose-50 border-rose-300'
        : 'bg-slate-50 border-dashed border-slate-300'}">
        {#if pickedChunks.length === 0}
          <span class="text-xs text-slate-400">Taabo erayada hoose si aad u dhisto jumladda...</span>
        {:else}
          {#each pickedChunks as ch}
            <button
              type="button"
              onclick={() => removeChunk(ch.id)}
              class="px-3 py-1.5 rounded-xl text-sm font-bold shadow-xs transition {scrambleSolved
                ? 'bg-emerald-600 text-white'
                : 'bg-white border border-slate-200 text-slate-900'}"
            >
              {ch.text}
            </button>
          {/each}
        {/if}
      </div>

      {#if scrambleError}
        <div class="flex items-center justify-between text-xs text-rose-700 font-semibold">
          <span>{scrambleError}</span>
          <button type="button" onclick={() => { pickedChunks = []; scrambleError = ''; }} class="inline-flex items-center gap-1 underline">
            <RotateCcw class="w-3 h-3" /><span>Nadiifi</span>
          </button>
        </div>
      {/if}

      {#if !scrambleSolved}
        <div class="flex flex-wrap gap-2">
          {#each availableChunks as ch (ch.id)}
            <button
              type="button"
              onclick={() => tapChunk(ch)}
              class="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-sm font-bold text-slate-900 hover:border-teal-600 active:scale-95 transition shadow-xs"
            >
              {ch.text}
            </button>
          {/each}
        </div>
      {:else}
        <!-- Step B: Now Speak the Completed Sentence Aloud -->
        <div class="space-y-3 pt-1">
          <p class="text-xs font-bold text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 class="w-4 h-4" />
            <span>Sax! Hadda kor ugu dhawaaq si aad u baasto.</span>
          </p>

          {#if engineState === 'RECORDING'}
            <div class="bg-rose-50 rounded-2xl p-3 flex items-center justify-center gap-1.5 h-11">
              {#each [0.4, 0.7, 1.0, 0.85, 0.55, 0.9, 0.6] as w}
                <div class="w-1.5 bg-rose-500 rounded-full transition-all duration-75" style="height: {Math.max(6, Math.min(28, Math.round(micLevel * w * 0.45)))}px"></div>
              {/each}
            </div>
          {/if}

          {#if scorePct !== null}
            <div class="rounded-2xl p-3.5 border flex items-center justify-between {scorePct >= 70
              ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'}">
              <div class="text-xs font-bold">
                {#if scorePct >= 70}
                  Waad Baastay! Cod cad ({delivery?.durationSec}s)
                {:else}
                  Codkaagu wuu yaraa hooseeyay — mar kale kor u dhawaaq!
                {/if}
              </div>
              {#if xpBadge}
                <span class="text-xs font-extrabold px-2.5 py-1 rounded-full bg-white text-teal-800">{xpBadge}</span>
              {/if}
            </div>
          {/if}

          {#if micError}<p class="text-xs text-rose-700">{micError}</p>{/if}

          <div class="flex gap-2">
            <button
              type="button"
              onclick={toggleRecord}
              class="flex-1 py-3.5 px-4 rounded-2xl font-extrabold text-sm text-white flex items-center justify-center gap-2 transition {engineState === 'RECORDING'
                ? 'bg-rose-600 animate-pulse'
                : 'bg-teal-700 hover:bg-teal-800'}"
            >
              {#if engineState === 'RECORDING'}<Square class="w-4 h-4" />{:else}<Mic class="w-4 h-4" />{/if}
              <span>{engineState === 'RECORDING' ? 'Jooji' : 'Ku Hadal Hadda'}</span>
            </button>

            {#if hasRecording}
              <button
                type="button"
                onclick={() => audioEngine.playUserRecording()}
                class="px-4 py-3.5 rounded-2xl bg-slate-100 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Headphones class="w-4 h-4" />
                <span>Is-Maqal</span>
              </button>
            {/if}
          </div>
        </div>
      {/if}
    </div>
  {/if}
</div>
