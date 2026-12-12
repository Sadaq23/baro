<script lang="ts">
  import { onMount } from 'svelte';
  import { ArrowLeft, CheckCircle2, Copy, Download, ExternalLink, Share2, Smartphone } from '@lucide/svelte';
  import { ANDROID_APK_URL, PUBLIC_SITE_URL } from '../../core/config/appMeta';
  import { safeSvgPath } from '../../core/security/sanitize';

  let os = $state<'android' | 'ios' | 'desktop'>('desktop');
  let copied = $state(false);

  onMount(() => {
    const ua = navigator.userAgent || '';
    if (/iPad|iPhone|iPod/i.test(ua)) os = 'ios';
    else if (/Android/i.test(ua)) os = 'android';
    else os = 'desktop';
  });

  async function copyShareLink() {
    const url = `${window.location.origin || PUBLIC_SITE_URL}/download`;
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
      setTimeout(() => (copied = false), 2500);
    } catch {
      // Ignore clipboard failure
    }
  }
</script>

<svelte:head>
  <title>Soo Deji Dheh — Android & iPhone</title>
</svelte:head>

<main class="min-h-screen bg-slate-50 py-6 px-4">
  <div class="max-w-md mx-auto space-y-5">
    <a href="/" class="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900">
      <ArrowLeft class="w-4 h-4" />
      <span>Fur App-ka Web-ka</span>
    </a>

    <!-- Hero -->
    <div class="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-xs text-center space-y-3">
      <img src={safeSvgPath('svg/app_icon.svg')} alt="Dheh" class="w-16 h-16 mx-auto rounded-2xl shadow-sm" />
      <h1 class="text-2xl font-extrabold text-slate-900">Dheh</h1>
      <p class="text-sm text-slate-600 leading-relaxed">
        Ku hadal Ingiriisi kalsooni leh — 5 daqiiqo maalintii, meel gaar ah oo cidna kugu maqlayn.
      </p>
      <a
        href="/"
        class="inline-flex items-center justify-center gap-2 w-full py-3 rounded-2xl bg-slate-900 text-white text-sm font-bold"
      >
        <ExternalLink class="w-4 h-4" />
        <span>Ku Bilow Web-ka Hadda</span>
      </a>
    </div>

    <!-- Android APK Card -->
    {#if ANDROID_APK_URL}
      <div class="bg-white rounded-3xl p-5 border-2 {os === 'android' ? 'border-teal-600' : 'border-slate-200/80'} space-y-3">
        <div class="flex items-center gap-2.5">
          <Smartphone class="w-5 h-5 text-teal-700" />
          <div>
            <h2 class="text-base font-extrabold text-slate-900">Android App (.apk)</h2>
            <p class="text-xs text-slate-500">Soo deji oo ku rakib taleefankaaga</p>
          </div>
        </div>

        <a
          href={ANDROID_APK_URL}
          rel="noopener noreferrer"
          class="w-full py-3.5 px-4 rounded-2xl bg-teal-700 hover:bg-teal-800 text-white text-sm font-extrabold flex items-center justify-center gap-2"
        >
          <Download class="w-4 h-4" />
          <span>Soo Deji Dheh.apk</span>
        </a>

        <ol class="text-xs text-slate-600 space-y-1.5 pt-1 list-decimal list-inside">
          <li>Taabo <strong>Soo Deji Dheh.apk</strong>.</li>
          <li>Markuu soo dego, fur faylka (Notifications / Downloads).</li>
          <li>Haddii taleefanku ku weydiiyo, ogolow <em>"Install unknown apps"</em>.</li>
        </ol>
      </div>
    {/if}

    <!-- iPhone / iPad Safari Guide -->
    <div class="bg-white rounded-3xl p-5 border-2 {os === 'ios' ? 'border-teal-600' : 'border-slate-200/80'} space-y-3">
      <div class="flex items-center gap-2.5">
        <Share2 class="w-5 h-5 text-teal-700" />
        <div>
          <h2 class="text-base font-extrabold text-slate-900">iPhone & iPad (Bilaash)</h2>
          <p class="text-xs text-slate-500">Ku rakib adigoo isticmaalaya Safari</p>
        </div>
      </div>

      <ol class="text-xs text-slate-700 space-y-2 leading-relaxed list-decimal list-inside">
        <li>Boggan ku fur biraawsarka <strong>Safari</strong>.</li>
        <li>Hoos ka taabo calaamadda <strong>Share</strong> (sanduuqa falaarta leh).</li>
        <li>Hoos u deg oo taabo <strong>"Add to Home Screen"</strong> — isla markiiba shaashadda ayuu ku soo baxayaa sidii app caadi ah.</li>
      </ol>
    </div>

    <!-- Copy Share Link -->
    <button
      type="button"
      onclick={copyShareLink}
      class="w-full py-3 rounded-2xl bg-white border border-slate-200 text-xs font-bold text-slate-700 inline-flex items-center justify-center gap-2"
    >
      {#if copied}
        <CheckCircle2 class="w-4 h-4 text-emerald-600" />
        <span>Link-ga waa la koobiyay!</span>
      {:else}
        <Copy class="w-4 h-4" />
        <span>Koobi Link-ga Wadaagista</span>
      {/if}
    </button>
  </div>
</main>
