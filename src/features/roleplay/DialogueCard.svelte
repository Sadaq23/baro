<script lang="ts">
  import type { DialogueScenario } from '../../core/storage/db';
  import type { AudioSessionFSM, AudioState } from '../../core/audio/AudioSessionFSM';
  import { evaluateSpeech, type WordFeedback } from '../../core/speech/PhraseMatcher';
  import { detectSpeechMode, listenOnce, type SpeechMode } from '../../core/speech/SpeechCheck';
  import { logLocalError } from '../../core/diagnostics/ErrorRingBuffer';

  interface ChatBubble {
    sender: 'partner' | 'user';
    textEn: string;
    textSo: string;
    audioHash?: string | null;
  }

  interface Props {
    scenario: DialogueScenario;
    fsm: AudioSessionFSM;
    audioState: AudioState;
    onScoreRecorded?: (itemId: string, scorePct: number, wasHiddenRecall: boolean, passed: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { scenario, fsm, audioState, onScoreRecorded }: Props = $props();

  let turnIdx = $state(0);
  let selectedOptIdx = $state(0);
  let history = $state<ChatBubble[]>([]);
  let finished = $state(false);
  let showSomaliPartner = $state(true);
  let imtixaanMode = $state(false); // Hides English options so user recalls from Somali!
  let revealedOpt = $state(false);
  let chatContainer = $state<HTMLDivElement | null>(null);

  let speechMode = $state<SpeechMode>('UNSUPPORTED');
  let checkingSpeech = $state(false);
  let feedback = $state<WordFeedback[] | null>(null);
  let lastScore = $state<number | null>(null);
  let speechError = $state('');

  const currentTurn = $derived(scenario.turns[turnIdx] ?? scenario.turns[0]);
  const activeOption = $derived(currentTurn?.options[selectedOptIdx] ?? currentTurn?.options[0]);
  const hasRecording = $derived(audioState !== 'RECORDING' && fsm.hasUserRecording());

  const TRAP_TIPS: Record<'P_B' | 'V_F' | 'TH', string> = {
    P_B: "Codka (P vs B): 'P' neef yar ku soo saar (ha dhihin B).",
    V_F: "Codka (V vs F): 'V' ilkaha sare dibinta hoose taabsii adigoo gariirinaya.",
    TH: "Codka (TH): Caaradda carrabka ilkaha dhexdooda geli si tartiib ah."
  };

  function initConversation() {
    const first = scenario.turns[0];
    turnIdx = 0;
    selectedOptIdx = 0;
    finished = false;
    revealedOpt = false;
    feedback = null;
    lastScore = null;
    speechError = '';
    history = first
      ? [{ sender: 'partner', textEn: first.partnerEn, textSo: first.partnerSo, audioHash: first.audioEnHash }]
      : [];
  }

  $effect(() => {
    const _id = scenario.id;
    initConversation();
  });

  $effect(() => {
    const _len = history.length;
    if (chatContainer) chatContainer.scrollTop = chatContainer.scrollHeight;
  });

  $effect(() => {
    detectSpeechMode().then((m) => (speechMode = m));
  });

  async function playAudio(hash?: string | null, rate: 1.0 | 0.75 = 1.0) {
    if (!hash) return;
    speechError = '';
    try {
      await fsm.playNative(`/audio/${hash}`, rate);
    } catch (e) {
      logLocalError('DialogueCard.playAudio', e);
      speechError = 'Codka lama shidi karin.';
    }
  }

  async function toggleRecord() {
    speechError = '';
    if (audioState === 'RECORDING') {
      fsm.stopRecording();
    } else {
      try {
        await fsm.startRecording();
      } catch (e) {
        logLocalError('DialogueCard.toggleRecord', e);
        speechError = 'Fadlan u ogolow makarafoonka biraawsarka.';
      }
    }
  }

  async function runSpeechCheck() {
    if (!activeOption) return;
    speechError = '';
    feedback = null;
    checkingSpeech = true;
    fsm.stopAll();
    try {
      const alts = await listenOnce(speechMode);
      const res = evaluateSpeech(activeOption.textEn, alts);
      feedback = res;
      const pts = res.reduce((s, w) => s + (w.status === 'MATCH' ? 1 : w.status === 'PHONETIC_CLOSE' ? 0.6 : 0), 0);
      lastScore = Math.round((pts / Math.max(1, res.length)) * 100);
    } catch (e: any) {
      speechError = e?.message || 'Mar kale isku day.';
    } finally {
      checkingSpeech = false;
    }
  }

  async function sendReply() {
    if (!activeOption) return;
    fsm.stopAll();
    if (onScoreRecorded) {
      const passed = imtixaanMode && (lastScore === null || lastScore >= 70);
      await onScoreRecorded(activeOption.id, lastScore ?? 80, imtixaanMode && !revealedOpt, passed);
    }

    history = [
      ...history,
      { sender: 'user', textEn: activeOption.textEn, textSo: activeOption.textSo, audioHash: activeOption.audioEnHash }
    ];

    feedback = null;
    lastScore = null;
    revealedOpt = false;
    speechError = '';

    if (turnIdx + 1 < scenario.turns.length) {
      turnIdx += 1;
      selectedOptIdx = 0;
      const nextTurn = scenario.turns[turnIdx];
      history = [
        ...history,
        { sender: 'partner', textEn: nextTurn.partnerEn, textSo: nextTurn.partnerSo, audioHash: nextTurn.audioEnHash }
      ];
      playAudio(nextTurn.audioEnHash, 1.0);
    } else {
      finished = true;
      history = [
        ...history,
        { sender: 'partner', textEn: scenario.closingEn, textSo: scenario.closingSo, audioHash: scenario.closingAudioEnHash }
      ];
      playAudio(scenario.closingAudioEnHash, 1.0);
    }
  }
</script>

<div class="bg-white rounded-3xl shadow-sm border border-slate-200 overflow-hidden">
  <!-- Chat Header -->
  <div class="bg-teal-700 text-white px-4 py-3 flex items-center justify-between gap-2">
    <div class="flex items-center gap-3 min-w-0">
      <img src="/{scenario.avatarSvg}" alt={scenario.partnerName} class="w-10 h-10 rounded-full bg-white p-0.5 shrink-0" />
      <div class="min-w-0">
        <h2 class="text-sm font-bold leading-tight truncate">{scenario.partnerName} • {scenario.titleSo}</h2>
        <p class="text-[11px] text-teal-100 truncate">{scenario.titleEn}</p>
      </div>
    </div>

    <div class="flex items-center gap-1.5 shrink-0">
      <button
        type="button"
        onclick={() => { imtixaanMode = !imtixaanMode; revealedOpt = false; }}
        class="text-[11px] font-bold px-2.5 py-1 rounded-full transition {imtixaanMode
          ? 'bg-amber-400 text-slate-900'
          : 'bg-teal-800/80 text-teal-100'}"
      >
        {imtixaanMode ? '🎯 Imtixaan (2×)' : '🎯 Imtixaan'}
      </button>
      <button
        type="button"
        onclick={() => (showSomaliPartner = !showSomaliPartner)}
        class="text-[11px] px-2 py-1 rounded-full bg-teal-800/80"
      >
        🇸🇴
      </button>
    </div>
  </div>

  <!-- Message Thread -->
  <div bind:this={chatContainer} class="bg-slate-50 p-3.5 space-y-2.5 max-h-60 overflow-y-auto border-b border-slate-200 scroll-smooth">
    {#each history as msg}
      <div class="flex {msg.sender === 'user' ? 'justify-end' : 'justify-start'}">
        <div
          class="max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-xs space-y-1 {msg.sender === 'user'
            ? 'bg-teal-600 text-white rounded-br-sm'
            : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm'}"
        >
          <p class="text-sm font-semibold leading-snug">{msg.textEn}</p>
          {#if showSomaliPartner || msg.sender === 'user'}
            <p class="text-xs {msg.sender === 'user' ? 'text-teal-100' : 'text-slate-500'}">
              {msg.textSo}
            </p>
          {/if}
          {#if msg.audioHash}
            <div class="flex gap-2 pt-1">
              <button
                type="button"
                onclick={() => playAudio(msg.audioHash, 1.0)}
                class="text-[11px] font-semibold px-2 py-0.5 rounded-full {msg.sender === 'user'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-700'}"
              >
                ▶ Dhageyso
              </button>
              <button
                type="button"
                onclick={() => playAudio(msg.audioHash, 0.75)}
                class="text-[11px] font-semibold px-2 py-0.5 rounded-full {msg.sender === 'user'
                  ? 'bg-teal-700 text-white'
                  : 'bg-slate-100 text-slate-700'}"
              >
                🐢 0.75x
              </button>
            </div>
          {/if}
        </div>
      </div>
    {/each}
  </div>

  <!-- Reply Deck -->
  <div class="p-4 space-y-3">
    {#if finished}
      <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center space-y-2.5">
        <p class="text-sm font-extrabold text-emerald-900">🏆 Sheekadii Waad Dhammaysay!</p>
        <p class="text-xs text-emerald-800">Markasta oo aad Imtixaan ku celiso, kalsoonidaadu way labanlaabantaa.</p>
        <button
          type="button"
          onclick={() => { fsm.stopAll(); initConversation(); }}
          class="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
        >
          🔄 Mar Kale Ku Celi
        </button>
      </div>
    {:else if activeOption}
      <div class="space-y-2">
        {#each currentTurn.options as opt, i}
          <button
            type="button"
            onclick={() => { selectedOptIdx = i; revealedOpt = false; feedback = null; fsm.stopAll(); }}
            class="w-full text-left p-2.5 rounded-xl border transition {i === selectedOptIdx
              ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600'
              : 'border-slate-200 bg-white hover:bg-slate-50'}"
          >
            <div class="text-sm font-bold text-slate-900">{opt.textSo}</div>
            {#if !imtixaanMode || revealedOpt}
              <div class="text-xs text-teal-800 mt-0.5 font-medium">{opt.textEn}</div>
            {/if}
          </button>
        {/each}
      </div>

      {#if imtixaanMode && !revealedOpt}
        <button
          type="button"
          onclick={() => (revealedOpt = true)}
          class="text-xs font-bold text-amber-800 underline"
        >
          👁 Waan ilowday — Tus jawaabta Ingiriisiga
        </button>
      {/if}

      {#if (!imtixaanMode || revealedOpt) && activeOption.soundTraps && activeOption.soundTraps.length > 0}
        <div class="bg-sky-50 border border-sky-100 rounded-xl p-2 space-y-0.5">
          {#each activeOption.soundTraps as trap}
            <p class="text-[11px] text-sky-900">{TRAP_TIPS[trap]}</p>
          {/each}
        </div>
      {/if}

      {#if feedback}
        <div class="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
          <p class="text-xs font-bold text-slate-800">Natiijo: {lastScore}%</p>
          <div class="flex flex-wrap gap-1.5">
            {#each feedback as item}
              <span
                class="px-2 py-0.5 rounded text-xs font-semibold {item.status === 'MATCH'
                  ? 'bg-emerald-100 text-emerald-900'
                  : item.status === 'PHONETIC_CLOSE'
                  ? 'bg-amber-100 text-amber-900'
                  : 'bg-orange-100 text-orange-900'}"
              >
                {item.word}
              </span>
            {/each}
          </div>
        </div>
      {/if}

      {#if speechError}
        <p class="text-xs text-rose-700 bg-rose-50 border border-rose-100 rounded-xl p-2">{speechError}</p>
      {/if}

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          onclick={() => playAudio(activeOption.audioEnHash, 1.0)}
          class="py-2 px-3 rounded-xl bg-slate-900 text-white text-xs font-semibold"
        >
          ▶ Dhageyso
        </button>
        <button
          type="button"
          onclick={() => playAudio(activeOption.audioEnHash, 0.75)}
          class="py-2 px-3 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold"
        >
          🐢 Tartiib
        </button>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <button
          type="button"
          onclick={toggleRecord}
          class="py-2.5 px-3 rounded-xl text-xs font-bold text-white transition {audioState === 'RECORDING'
            ? 'bg-rose-600 animate-pulse'
            : 'bg-teal-600 hover:bg-teal-700'}"
        >
          {audioState === 'RECORDING' ? '⏹ Jooji' : '🎙 Ku Hadal'}
        </button>

        <button
          type="button"
          disabled={!hasRecording}
          onclick={() => fsm.playUserRecording()}
          class="py-2.5 px-3 rounded-xl text-xs font-semibold border transition {hasRecording
            ? 'bg-teal-50 border-teal-200 text-teal-900'
            : 'bg-slate-50 border-slate-200 text-slate-400 cursor-not-allowed'}"
        >
          🎧 Is-Maqal
        </button>
      </div>

      <div class="flex gap-2">
        {#if speechMode !== 'UNSUPPORTED'}
          <button
            type="button"
            disabled={checkingSpeech}
            onclick={runSpeechCheck}
            class="flex-1 py-2.5 px-3 rounded-xl border border-slate-300 text-slate-700 text-xs font-semibold"
          >
            {checkingSpeech ? '🎙 Hadal...' : '✨ Hubi'}
          </button>
        {/if}

        <button
          type="button"
          onclick={sendReply}
          class="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold active:scale-95 transition"
        >
          📤 Dir Jawaabta →
        </button>
      </div>
    {/if}
  </div>
</div>
