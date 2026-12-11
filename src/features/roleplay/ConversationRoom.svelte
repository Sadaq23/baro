<script lang="ts">
  import { onDestroy } from 'svelte';
  import { ChevronDown, Eye, Headphones, Mic, Play, RotateCcw, Send, Square, X } from '@lucide/svelte';
  import type { DialogueScenario } from '../../core/storage/db';
  import { audioEngine, type EngineState } from '../../core/audio/AudioEngine';
  import {
    createInitialTokens,
    getSpeechCapability,
    matchReciteReveal,
    startLiveRecite,
    type LiveReciteSession,
    type RevealToken,
    type SpeechCapability
  } from '../../core/speech/SpeechEngine';
  import { safeAudioUrl, safeSvgPath } from '../../core/security/sanitize';

  interface ChatBubble {
    sender: 'partner' | 'user';
    textEn: string;
    textSo: string;
    audioHash?: string | null;
  }

  interface Props {
    scenarios: DialogueScenario[];
    onPassed?: (itemId: string, scorePct: number, isChallenge: boolean) => Promise<{ earnedXp: number; isNewBest: boolean }>;
  }

  let { scenarios, onPassed }: Props = $props();

  let scenarioIdx = $state(0);
  let showPicker = $state(false);
  let turnIdx = $state(0);
  let selectedOptIdx = $state(0);
  let history = $state<ChatBubble[]>([]);
  let finished = $state(false);
  let challengeMode = $state(false);

  let engineState = $state<EngineState>('IDLE');
  let hasRecording = $state(false);
  let capability = $state<SpeechCapability>('FALLBACK_ONLY');
  let liveListening = $state(false);
  let liveSession: LiveReciteSession | null = null;
  let tokens = $state<RevealToken[]>([]);
  let lastScore = $state<number | null>(null);
  let chatBox = $state<HTMLDivElement | null>(null);

  const scenario = $derived(scenarios[scenarioIdx] ?? scenarios[0]);
  const currentTurn = $derived(scenario?.turns[turnIdx] ?? scenario?.turns[0]);
  const activeOption = $derived(currentTurn?.options[selectedOptIdx] ?? currentTurn?.options[0]);

  const unsub = audioEngine.subscribe((ev) => {
    if (ev.type === 'state') {
      engineState = ev.state;
      hasRecording = audioEngine.hasUserRecording();
    } else if (ev.type === 'recorded' && ev.metrics.loudEnough) {
      lastScore = 88;
    }
  });

  async function stopLive() {
    if (liveSession) {
      await liveSession.stop();
      liveSession = null;
    }
    liveListening = false;
  }

  onDestroy(() => {
    unsub();
    stopLive();
    audioEngine.stopAll();
  });

  function resetChat() {
    if (!scenario) return;
    stopLive();
    audioEngine.stopAll();
    turnIdx = 0;
    selectedOptIdx = 0;
    finished = false;
    lastScore = null;
    const first = scenario.turns[0];
    history = first
      ? [{ sender: 'partner', textEn: first.partnerEn, textSo: first.partnerSo, audioHash: first.audioEnHash }]
      : [];
    tokens = createInitialTokens(first?.options[0]?.textEn || '');
  }

  $effect(() => {
    getSpeechCapability().then((c) => (capability = c));
  });

  $effect(() => {
    const _id = scenario?.id;
    resetChat();
  });

  $effect(() => {
    if (activeOption) {
      tokens = createInitialTokens(activeOption.textEn);
      lastScore = null;
    }
  });

  $effect(() => {
    const _len = history.length;
    if (chatBox) chatBox.scrollTop = chatBox.scrollHeight;
  });

  async function playHash(hash?: string | null, rate = 1.0) {
    const url = safeAudioUrl(hash);
    if (url) await audioEngine.playUrl(url, rate).catch(() => {});
  }

  async function toggleSpeak() {
    if (capability !== 'FALLBACK_ONLY') {
      if (liveListening) {
        await stopLive();
        return;
      }
      audioEngine.stopAll();
      liveListening = true;
      try {
        liveSession = await startLiveRecite(
          capability,
          (matches) => {
            const res = matchReciteReveal(tokens, matches);
            tokens = res.tokens;
            lastScore = res.scorePct;
          },
          () => {
            liveListening = false;
            liveSession = null;
          }
        );
        return;
      } catch {
        liveListening = false;
        capability = 'FALLBACK_ONLY';
      }
    }

    if (engineState === 'RECORDING') {
      audioEngine.stopRecording();
    } else {
      await audioEngine.startRecording(10000).catch(() => {});
    }
  }

  async function sendReply() {
    if (!activeOption || !scenario) return;
    await stopLive();
    audioEngine.stopAll();

    if (challengeMode && onPassed) {
      await onPassed(activeOption.id, lastScore ?? 80, true);
    }

    history = [
      ...history,
      { sender: 'user', textEn: activeOption.textEn, textSo: activeOption.textSo, audioHash: activeOption.audioEnHash }
    ];

    if (turnIdx + 1 < scenario.turns.length) {
      turnIdx += 1;
      selectedOptIdx = 0;
      const nxt = scenario.turns[turnIdx];
      history = [
        ...history,
        { sender: 'partner', textEn: nxt.partnerEn, textSo: nxt.partnerSo, audioHash: nxt.audioEnHash }
      ];
      playHash(nxt.audioEnHash, 1.0);
    } else {
      finished = true;
      history = [
        ...history,
        { sender: 'partner', textEn: scenario.closingEn, textSo: scenario.closingSo, audioHash: scenario.closingAudioEnHash }
      ];
      playHash(scenario.closingAudioEnHash, 1.0);
    }
  }
</script>

{#if scenario}
  <div class="space-y-3">
    <!-- Single Scenario Switcher Bar -->
    <div class="flex items-center justify-between bg-white rounded-2xl px-3.5 py-2.5 border border-slate-200">
      <div class="flex items-center gap-2.5 min-w-0">
        <img src={safeSvgPath(scenario.avatarSvg)} alt="" class="w-8 h-8 rounded-full shrink-0" />
        <div class="min-w-0">
          <p class="text-xs font-extrabold text-slate-900 truncate">{scenario.titleSo}</p>
          <p class="text-[11px] text-slate-500 truncate">{scenario.partnerName} • {scenario.titleEn}</p>
        </div>
      </div>

      <button
        type="button"
        onclick={() => (showPicker = true)}
        class="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 text-slate-800 text-xs font-bold"
      >
        <span>Sheeko Kale</span>
        <ChevronDown class="w-3.5 h-3.5" />
      </button>
    </div>

    <!-- Clean Chat Card -->
    <div class="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs">
      <div class="bg-teal-700 text-white px-4 py-2.5 flex items-center justify-between">
        <span class="text-xs font-bold">Qolka Sheekada</span>
        <button
          type="button"
          onclick={() => (challengeMode = !challengeMode)}
          class="text-[11px] font-bold px-3 py-1 rounded-full transition {challengeMode
            ? 'bg-amber-400 text-slate-950'
            : 'bg-teal-800 text-teal-100'}"
        >
          {challengeMode ? 'Imtixaan (2× XP)' : 'Imtixaan (Qari)'}
        </button>
      </div>

      <div bind:this={chatBox} class="bg-slate-50 p-3.5 space-y-2.5 max-h-64 overflow-y-auto border-b border-slate-200">
        {#each history as msg}
          <div class="flex {msg.sender === 'user' ? 'justify-end' : 'justify-start'}">
            <div
              class="max-w-[85%] rounded-2xl px-3.5 py-2.5 space-y-1 {msg.sender === 'user'
                ? 'bg-teal-700 text-white rounded-br-sm'
                : 'bg-white text-slate-900 border border-slate-200 rounded-bl-sm'}"
            >
              <p class="text-sm font-semibold leading-snug">{msg.textEn}</p>
              <p class="text-xs {msg.sender === 'user' ? 'text-teal-100' : 'text-slate-500'}">{msg.textSo}</p>
              {#if msg.audioHash}
                <div class="flex gap-2 pt-1">
                  <button
                    type="button"
                    onclick={() => playHash(msg.audioHash, 1.0)}
                    class="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full {msg.sender === 'user' ? 'bg-teal-800 text-white' : 'bg-slate-100 text-slate-700'}"
                  >
                    <Play class="w-3 h-3" /><span>Maqal</span>
                  </button>
                  <button
                    type="button"
                    onclick={() => playHash(msg.audioHash, 0.75)}
                    class="text-[11px] font-semibold px-2 py-0.5 rounded-full {msg.sender === 'user' ? 'bg-teal-800 text-white' : 'bg-slate-100 text-slate-700'}"
                  >
                    0.75x
                  </button>
                </div>
              {/if}
            </div>
          </div>
        {/each}
      </div>

      <!-- Calm Reply Deck -->
      <div class="p-4 space-y-3">
        {#if finished}
          <div class="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center space-y-2">
            <p class="text-sm font-extrabold text-emerald-950">Sheekadii Waad Dhammaysay!</p>
            <button
              type="button"
              onclick={resetChat}
              class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold"
            >
              <RotateCcw class="w-3.5 h-3.5" />
              <span>Mar Kale Ku Celi</span>
            </button>
          </div>
        {:else if activeOption}
          <div class="space-y-2">
            {#each currentTurn.options as opt, i}
              <button
                type="button"
                onclick={() => { selectedOptIdx = i; }}
                class="w-full text-left p-3 rounded-2xl border transition {i === selectedOptIdx
                  ? 'border-teal-600 bg-teal-50 ring-1 ring-teal-600'
                  : 'border-slate-200 bg-white'}"
              >
                <div class="text-sm font-bold text-slate-900">{opt.textSo}</div>
                {#if !challengeMode}
                  <div class="text-xs text-teal-800 mt-0.5">{opt.textEn}</div>
                {/if}
              </button>
            {/each}
          </div>

          {#if challengeMode}
            <div class="bg-slate-50 rounded-xl p-2.5 border border-slate-200 flex flex-wrap gap-1.5">
              {#each tokens as tok}
                <span class="px-2 py-0.5 rounded text-xs font-bold {tok.state === 'UNLOCKED' ? 'bg-emerald-100 text-emerald-950' : 'bg-slate-200 text-slate-400'}">
                  {tok.state === 'UNLOCKED' ? tok.display : tok.display.replace(/[a-zA-Z]/g, '•')}
                </span>
              {/each}
              <button
                type="button"
                onclick={() => (tokens = tokens.map((t) => ({ ...t, state: 'UNLOCKED' })))}
                class="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-amber-800"
              >
                <Eye class="w-3 h-3" /><span>Tus</span>
              </button>
            </div>
          {/if}

          <!-- Max 3 Primary Controls Visible -->
          <div class="flex items-center gap-2">
            {#if !challengeMode}
              <button
                type="button"
                onclick={() => playHash(activeOption.audioEnHash, 1.0)}
                class="p-3 rounded-2xl bg-slate-100 text-slate-800"
                title="Dhageyso"
              >
                <Play class="w-4 h-4" />
              </button>
            {/if}

            <button
              type="button"
              onclick={toggleSpeak}
              class="flex-1 py-3 px-3 rounded-2xl text-xs font-extrabold text-white flex items-center justify-center gap-1.5 {liveListening || engineState === 'RECORDING'
                ? 'bg-rose-600 animate-pulse'
                : 'bg-teal-600'}"
            >
              {#if liveListening || engineState === 'RECORDING'}<Square class="w-4 h-4" />{:else}<Mic class="w-4 h-4" />{/if}
              <span>{liveListening || engineState === 'RECORDING' ? 'Jooji' : 'Ku Hadal'}</span>
            </button>

            {#if hasRecording}
              <button
                type="button"
                onclick={() => audioEngine.playUserRecording()}
                class="p-3 rounded-2xl bg-teal-50 border border-teal-200 text-teal-900"
                title="Is-Maqal"
              >
                <Headphones class="w-4 h-4" />
              </button>
            {/if}

            <button
              type="button"
              onclick={sendReply}
              class="py-3 px-4 rounded-2xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <span>Dir</span>
              <Send class="w-3.5 h-3.5" />
            </button>
          </div>
        {/if}
      </div>
    </div>
  </div>
{/if}

{#if showPicker}
  <div class="fixed inset-0 bg-slate-900/40 z-50 flex items-end sm:items-center justify-center p-3">
    <div class="bg-white w-full max-w-md rounded-3xl p-4 space-y-3 max-h-[80vh] overflow-y-auto shadow-xl">
      <div class="flex items-center justify-between">
        <h3 class="text-base font-extrabold text-slate-900">Dooro Sheeko</h3>
        <button type="button" onclick={() => (showPicker = false)} class="p-1.5 rounded-xl bg-slate-100">
          <X class="w-4 h-4" />
        </button>
      </div>
      {#each scenarios as sc, idx}
        <button
          type="button"
          onclick={() => { scenarioIdx = idx; showPicker = false; }}
          class="w-full p-3 rounded-2xl border flex items-center gap-3 text-left {idx === scenarioIdx ? 'border-teal-600 bg-teal-50' : 'border-slate-200'}"
        >
          <img src={safeSvgPath(sc.avatarSvg)} alt="" class="w-9 h-9 rounded-full" />
          <div>
            <div class="text-sm font-bold text-slate-900">{sc.titleSo}</div>
            <div class="text-xs text-slate-500">{sc.partnerName} • {sc.titleEn}</div>
          </div>
        </button>
      {/each}
    </div>
  </div>
{/if}
