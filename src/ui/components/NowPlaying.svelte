<script lang="ts">
  /** Ô "Đang phát": bài đang phát trên máy + nút điều khiển + vạch mức âm thanh (bản desktop). */
  import { onMount } from 'svelte';
  import { media } from '../media.svelte';
  import { t } from '../../i18n/index.svelte';
  import Icon from './Icon.svelte';

  let { compact = false }: { compact?: boolean } = $props();

  onMount(() => media.use());

  const info = $derived(media.info);
  const SEGMENTS = 28;
  /** Đỉnh 0..1 → vị trí trên thang -48..0 dBFS. */
  const toPos = (p: number) => (p <= 0 ? 0 : Math.max(0, Math.min(1, (20 * Math.log10(p) + 48) / 48)));
  const lit = $derived(media.level.map((p) => Math.round(toPos(p) * SEGMENTS)));

  function appName(id: string): string {
    if (!id) return '';
    const last = id.split('!').pop() ?? id;
    const base = last.replace(/\.exe$/i, '').split(/[\\/]/).pop() ?? last;
    const word = base.includes('.') ? (base.split('.').pop() ?? base) : base;
    return word.charAt(0).toUpperCase() + word.slice(1);
  }
</script>

{#if media.available}
  <section class="np card" class:compact>
    {#if info?.thumb}<div class="glow" style="background-image:url({info.thumb})"></div>{/if}
    <div class="cover">
      {#if info?.thumb}
        <img src={info.thumb} alt="" />
      {:else}
        <Icon name="music" size={compact ? 18 : 22} />
      {/if}
    </div>
    <div class="meta">
      <span class="label">{info ? (info.playing ? t('np.playing') : t('np.paused')) : t('np.title')}{info?.app ? ` · ${appName(info.app)}` : ''}</span>
      <span class="title">{info?.title || t('np.nothing')}</span>
      {#if info?.artist}<span class="artist">{info.artist}</span>{:else if !info}<span class="artist">{t('np.hint')}</span>{/if}
    </div>
    <div class="ctrl">
      <button class="btn ghost icon" disabled={!info?.canPrev} onclick={() => media.control('prev')} aria-label={t('np.prev')}><Icon name="prev" size={16} /></button>
      <button class="btn icon main" disabled={!info} onclick={() => media.control('toggle')} aria-label={info?.playing ? t('np.pause') : t('np.play')}>
        <Icon name={info?.playing ? 'pause' : 'play'} size={16} />
      </button>
      <button class="btn ghost icon" disabled={!info?.canNext} onclick={() => media.control('next')} aria-label={t('np.next')}><Icon name="next" size={16} /></button>
    </div>
    <div class="meter" aria-hidden="true">
      {#each lit as n, ch (ch)}
        <div class="ch">
          <span class="lr">{ch === 0 ? 'L' : 'R'}</span>
          <div class="segs">
            {#each { length: SEGMENTS } as _, i (i)}
              <span class="seg" class:on={i < n} class:hot={i >= SEGMENTS - 3} class:warm={i >= SEGMENTS - 8 && i < SEGMENTS - 3}></span>
            {/each}
          </div>
        </div>
      {/each}
    </div>
  </section>
{/if}

<style>
  .np {
    position: relative;
    overflow: hidden;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas: 'cover meta ctrl' 'meter meter meter';
    align-items: center;
    gap: 12px 14px;
    padding: 14px 16px;
  }
  .glow {
    position: absolute;
    inset: -40px;
    background-size: cover;
    background-position: center;
    filter: blur(40px) saturate(1.4);
    opacity: 0.22;
    pointer-events: none;
  }
  .np > :not(.glow) {
    position: relative;
  }
  .cover {
    grid-area: cover;
    width: 56px;
    height: 56px;
    border-radius: 10px;
    overflow: hidden;
    display: grid;
    place-items: center;
    background: var(--bg-elev);
    border: 1px solid var(--line-soft);
    color: var(--text-faint);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.35);
  }
  .cover img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .meta {
    grid-area: meta;
    display: grid;
    min-width: 0;
  }
  .label {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--accent);
  }
  .title {
    font-weight: 600;
    font-size: 15px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .artist {
    font-size: 13px;
    color: var(--text-dim);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .ctrl {
    grid-area: ctrl;
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .main {
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: var(--accent);
    border-color: var(--accent);
    color: #06201d;
  }
  .main:hover:not(:disabled) {
    filter: brightness(1.08);
  }
  .meter {
    grid-area: meter;
    display: grid;
    gap: 4px;
  }
  .ch {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .lr {
    width: 10px;
    font-size: 10px;
    color: var(--text-faint);
  }
  .segs {
    flex: 1;
    display: grid;
    grid-template-columns: repeat(28, 1fr);
    gap: 3px;
  }
  .seg {
    height: 5px;
    border-radius: 2px;
    background: var(--line);
    transition: background 0.06s;
  }
  .seg.on {
    background: var(--accent);
  }
  .seg.on.warm {
    background: var(--warn);
  }
  .seg.on.hot {
    background: var(--danger);
  }
  .compact {
    padding: 10px 12px;
  }
  .compact .cover {
    width: 44px;
    height: 44px;
  }
</style>
