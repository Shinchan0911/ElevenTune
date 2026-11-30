<script lang="ts">
  /**
   * EQ theo sở thích: bấm Bắt đầu → tạm dừng mọi nhạc trên máy, phát bài mẫu, nghe A/B 9 lượt → EQ cá nhân.
   * Kết thúc / huỷ / rời trang → dừng bài mẫu và phát tiếp các trình phát đã bị dừng.
   */
  import { onDestroy } from 'svelte';
  import { app } from '../app.svelte';
  import { presets } from '../presets.svelte';
  import { tool } from '../tools.svelte';
  import { t } from '../../i18n/index.svelte';
  import { bandsFor, currentTrial, pick, startTuner, TOTAL, valuesFor, type TunerState } from '../../dsp/preference';
  import { media } from '../media.svelte';
  import { SAMPLE } from '../sample';
  import Icon from '../components/Icon.svelte';
  import MiniCurve from '../components/MiniCurve.svelte';

  let { onclose }: { onclose: () => void } = $props();

  let st = $state.raw<TunerState | null>(null);
  let history = $state.raw<TunerState[]>([]);
  let side = $state<'A' | 'B'>('A');
  let done = $state(false);
  let saved = $state(false);

  const trial = $derived(st ? currentTrial(st) : null);

  let audio: HTMLAudioElement | undefined = $state();
  let playing = $state(false);
  let audioError = $state(false);
  let loadingAudio = $state(false);

  async function playSample() {
    if (!audio) return;
    audioError = false;
    loadingAudio = true;
    try {
      await audio.play();
    } catch {
      audioError = true;
    } finally {
      loadingAudio = false;
    }
  }

  function stopSample() {
    audio?.pause();
  }

  /** Dừng bài mẫu và trả lại nhạc của người dùng. */
  async function endSession() {
    stopSample();
    await media.resume();
  }

  function listen(s: 'A' | 'B') {
    if (!st) return;
    side = s;
    tool.apply(bandsFor(valuesFor(st, s)));
  }

  async function start() {
    if (!(await tool.begin())) {
      app.reportError(new Error(t('tool.needWrite')));
      return;
    }
    history = [];
    done = false;
    saved = false;
    st = startTuner();
    listen('A');
    await media.pauseAll();
    if (audio) audio.currentTime = 0;
    await playSample();
  }

  function choose(c: 'A' | 'B' | '=') {
    if (!st) return;
    history = [...history, st];
    st = pick(st, c);
    if (!currentTrial(st)) {
      done = true;
      tool.apply(bandsFor(st.values));
      return;
    }
    listen('A');
  }

  function back() {
    const prev = history.at(-1);
    if (!prev) return;
    history = history.slice(0, -1);
    st = prev;
    done = false;
    listen('A');
  }

  function keep() {
    tool.finish();
    void endSession();
    app.tab = 'eq';
  }

  async function saveAsPreset() {
    await presets.saveCurrent(t('taste.presetName'), t('taste.presetDesc'));
    saved = true;
  }

  const paramLabel = (p: string) => t(`taste.${p}` as 'taste.bass');
  const fmt = (v: number) => (v > 0 ? `+${v}` : `${v}`);

  onDestroy(() => {
    if (tool.active) void tool.cancel();
    void endSession();
  });
</script>

<div class="wrap">
  <audio
    bind:this={audio}
    src={SAMPLE.src}
    loop
    preload="auto"
    onplay={() => (playing = true)}
    onpause={() => ((playing = false), (loadingAudio = false))}
    onwaiting={() => (loadingAudio = true)}
    onplaying={() => ((loadingAudio = false), (audioError = false))}
    onerror={() => ((audioError = true), (loadingAudio = false))}
  ></audio>
  {#if st}
    <div class="track">
      <button class="btn icon play" onclick={() => (playing ? stopSample() : playSample())} aria-label={playing ? t('np.pause') : t('np.play')}>
        <Icon name={playing ? 'pause' : 'play'} size={16} />
      </button>
      <div class="tmeta">
        <span>{SAMPLE.title} — {SAMPLE.artist}</span>
        {#if audioError}<span class="err small">{t('player.sampleError')}</span>
        {:else if loadingAudio}<span class="faint small">{t('player.loading')}</span>
        {:else}<span class="faint credit">{SAMPLE.credit}</span>{/if}
      </div>
    </div>
  {/if}

  {#if !st}
    <section class="card intro">
      <p>{t('taste.intro')}</p>
      <ol class="dim">
        <li>{t('taste.step1')}</li>
        <li>{t('taste.step2')}</li>
        <li>{t('taste.step3')}</li>
      </ol>
      <div><button class="btn primary" disabled={!tool.ready} onclick={start}>{t('tool.start')}</button></div>
      {#if !tool.ready}<p class="faint small">{t('tool.needWrite')}</p>{/if}
    </section>
  {:else if !done && trial}
    <section class="card run">
      <div class="progress">
        <span class="dim">{t('taste.round', { n: st.index + 1, total: TOTAL })} · <strong>{paramLabel(trial.param)}</strong></span>
        <div class="bar"><span style="width:{(st.index / TOTAL) * 100}%"></span></div>
      </div>

      <div class="ab">
        {#each ['A', 'B'] as const as s (s)}
          <button class="side" class:on={side === s} onclick={() => listen(s)}>
            <span class="letter">{s}</span>
            <span class="faint small">{side === s ? t('taste.playing') : t('taste.listen')}</span>
          </button>
        {/each}
      </div>

      <div class="choices">
        <button class="btn" onclick={() => choose('A')}>{t('taste.preferA')}</button>
        <button class="btn ghost" onclick={() => choose('=')}>{t('taste.same')}</button>
        <button class="btn" onclick={() => choose('B')}>{t('taste.preferB')}</button>
      </div>
      <div class="row foot">
        <button class="btn small ghost" disabled={history.length === 0} onclick={back}>{t('taste.back')}</button>
        <span class="grow"></span>
        <span class="faint small">{t('taste.tip')}</span>
      </div>
    </section>
  {:else if st}
    <section class="card result">
      <h2>{t('taste.done')}</h2>
      <MiniCurve bands={bandsFor(st.values)} height={70} />
      <div class="vals">
        {#each ['bass', 'mid', 'treble'] as const as p (p)}
          <div><span class="faint small">{paramLabel(p)}</span><span class="mono">{fmt(st.values[p])} dB</span></div>
        {/each}
      </div>
      <div class="row">
        <button class="btn primary" onclick={keep}>{t('taste.keep')}</button>
        <button class="btn" disabled={saved} onclick={saveAsPreset}>{saved ? t('taste.saved') : t('eq.saveAsPreset')}</button>
        <button class="btn ghost" onclick={start}>{t('taste.again')}</button>
        <span class="grow"></span>
        <button class="btn ghost" onclick={async () => { await tool.cancel(); await endSession(); onclose(); }}>{t('tool.discard')}</button>
      </div>
      <p class="faint small">{t('tool.ramNote')}</p>
    </section>
  {/if}
</div>

<style>
  .wrap {
    display: grid;
    gap: 14px;
  }
  .track {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg-elev);
  }
  .play {
    border-radius: 50%;
    background: var(--accent);
    border-color: var(--accent);
    color: var(--accent-ink);
  }
  .tmeta {
    display: grid;
    min-width: 0;
  }
  .credit {
    font-size: 11px;
  }
  .err {
    color: var(--danger);
  }
  .intro,
  .run,
  .result {
    display: grid;
    gap: 14px;
  }
  ol {
    margin: 0;
    padding-left: 20px;
    display: grid;
    gap: 4px;
  }
  .progress {
    display: grid;
    gap: 8px;
  }
  .bar {
    height: 4px;
    border-radius: 2px;
    background: var(--line);
    overflow: hidden;
  }
  .bar span {
    display: block;
    height: 100%;
    background: var(--accent);
    transition: width 0.2s;
  }
  .ab {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .side {
    display: grid;
    place-items: center;
    gap: 4px;
    height: 150px;
    border-radius: var(--radius);
    border: 1px solid var(--line);
    background: var(--bg-elev);
    transition: border-color 0.18s, background-color 0.18s, transform 0.1s;
  }
  .side:active {
    transform: scale(0.98);
  }
  .side:hover {
    border-color: #344055;
  }
  .side.on {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .letter {
    font-size: 44px;
    font-weight: 700;
    line-height: 1;
  }
  .side.on .letter {
    color: var(--accent);
  }
  .letter {
    transition: color 0.18s, transform 0.18s;
  }
  .side.on .letter {
    transform: scale(1.08);
  }
  .choices {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    gap: 10px;
  }
  .vals {
    display: flex;
    gap: 28px;
  }
  .vals div {
    display: grid;
  }
</style>
