<script lang="ts">
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import { featureVisible } from '../../drivers/types';
  import { vidPid } from '../../drivers/registry';
  import FirmwareBanner from '../components/FirmwareBanner.svelte';
  import NoReplyCard from '../components/NoReplyCard.svelte';
  import { ask } from '../confirm.svelte';

  const caps = $derived(app.driver?.capabilities ?? null);
  const s = $derived(app.settings);
  const vol = $derived(s?.volume ?? null);
  const vcaps = $derived(caps?.volume ?? null);
  const busy = $derived(app.readOnly || app.saving !== null);
  const volEnabled = $derived(!!vcaps && vol !== null && !busy);
  /** JA11: ~1,02 dB mỗi bậc; 0 dB = bậc 60. */
  const rel = $derived(vcaps && vol !== null ? (vol - vcaps.max) * 1.02 : null);
  const showMic = $derived(!!caps && featureVisible(caps.mic, app.experimental));
  const showUac = $derived(!!caps && featureVisible(caps.uacMode, app.experimental));

  async function toggleMic(on: boolean) {
    const ok = await ask({
      title: on ? t('set.micOnTitle') : t('set.micOffTitle'),
      message: t('set.micConfirm', { state: on ? t('set.on') : t('set.off') }),
      note: on ? t('set.micOnWarning') : undefined,
      confirm: on ? t('set.micOnBtn') : t('set.micOffBtn'),
    });
    if (ok) void app.setMic(on);
  }

  async function pickUac(mode: number) {
    if (!caps || s?.uacMode === mode) return;
    const name = caps.uacMode.options.find((o) => o.id === mode)?.name ?? String(mode);
    const ok = await ask({ title: t('set.uacTitle', { mode: name }), message: t('set.uacConfirm', { mode: name }), confirm: t('set.uacBtn', { mode: name }) });
    if (ok) void app.setUacMode(mode);
  }
</script>

<div class="page">
  <header class="page-head">
    <h1>{t('nav.device')}</h1>
    <button class="btn small ghost" onclick={() => app.userDisconnect()}>{t('dev.disconnect')}</button>
  </header>

  <NoReplyCard />
  <FirmwareBanner />

  {#if vcaps && featureVisible(vcaps, app.experimental)}
    <section class="card">
      <div class="card-head"><h2>{t('vol.title')}</h2></div>
      {#if vol === null && app.settingsLoading}
        <p class="dim"><span class="spin"></span>{t('dev.reading')}</p>
      {:else if vol === null}
        <p class="dim">{t('vol.unreadable')} <span class="faint small">{t('dev.autoRetry')}</span></p>
      {:else}
        <div class="vol">
          <div class="big">
            <span class="mono value">{vol}</span>
            <span class="faint">/ {vcaps.max}</span>
            {#if rel !== null}<span class="mono dim rel">{rel === 0 ? '0' : rel.toFixed(1)} dB</span>{/if}
          </div>
          <div class="row slider">
            <button class="btn icon" disabled={!volEnabled || vol <= vcaps.min} onclick={() => app.setVolume(vol - 1)} aria-label={t('vol.down')}>−</button>
            <input class="grow" type="range" min={vcaps.min} max={vcaps.max} step="1" value={vol} disabled={!volEnabled} oninput={(e) => app.setVolume(parseInt((e.currentTarget as HTMLInputElement).value, 10))} aria-label={t('vol.title')} />
            <button class="btn icon" disabled={!volEnabled || vol >= vcaps.max} onclick={() => app.setVolume(vol + 1)} aria-label={t('vol.up')}>+</button>
          </div>
        </div>
        <p class="faint small">{t('vol.hint')}</p>
      {/if}
    </section>
  {/if}

  {#if caps && (showMic || showUac)}
    <section class="card">
      <div class="card-head"><h2>{t('set.title')}</h2></div>
      {#if showMic}
        <div class="setting">
          <div>
            <div class="label">{t('set.mic')}</div>
            <div class="desc">{t('set.micHelp')}</div>
          </div>
          {#if (!s || s.mic === null) && app.settingsLoading}
            <span class="badge"><span class="spin"></span>{t('dev.reading')}</span>
          {:else if !s || s.mic === null}
            <span class="badge warn" title={t('dev.autoRetry')}>{t('dev.unknown')}</span>
          {:else}
            <div class="seg" role="radiogroup" aria-label={t('set.mic')}>
              <button role="radio" aria-checked={s.mic} class:on={s.mic} disabled={busy} onclick={() => !s.mic && toggleMic(true)}>{t('set.on')}</button>
              <button role="radio" aria-checked={!s.mic} class:on={!s.mic} disabled={busy} onclick={() => s.mic && toggleMic(false)}>{t('set.off')}</button>
            </div>
          {/if}
        </div>
      {/if}
      {#if showUac}
        <div class="setting">
          <div>
            <div class="label">{t('set.uac')}</div>
            <div class="desc">{t('set.uacHelp')}</div>
          </div>
          {#if (!s || s.uacMode === null) && app.settingsLoading}
            <span class="badge"><span class="spin"></span>{t('dev.reading')}</span>
          {:else if !s || s.uacMode === null}
            <span class="badge warn" title={t('dev.autoRetry')}>{t('dev.unknown')}</span>
          {:else}
            <div class="seg" role="radiogroup" aria-label={t('set.uac')}>
              {#each caps.uacMode.options as o (o.id)}
                <button role="radio" aria-checked={s.uacMode === o.id} class:on={s.uacMode === o.id} disabled={busy} onclick={() => pickUac(o.id)}>{o.name}</button>
              {/each}
            </div>
          {/if}
        </div>
      {/if}
    </section>
  {/if}

  {#if app.info}
    <section class="card">
      <div class="card-head"><h2>{t('dev.info')}</h2></div>
      <dl class="info selectable">
        <dt>{t('dev.name')}</dt>
        <dd>{app.info.name}</dd>
        <dt>{t('dev.firmware')}</dt>
        <dd class="mono">{app.info.firmwareVersion ?? t('dev.unknown')}</dd>
        <dt>{t('dev.rate')}</dt>
        <dd>{app.info.sampleRate ?? t('dev.unknown')}</dd>
        <dt>{t('dev.vidpid')}</dt>
        <dd class="mono">{vidPid(app.info)}</dd>
        {#if app.info.serial}
          <dt>{t('dev.serial')}</dt>
          <dd class="mono">{app.info.serial}</dd>
        {/if}
      </dl>
    </section>
  {/if}
</div>

<style>
  .spin {
    display: inline-block;
    width: 11px;
    height: 11px;
    margin-right: 6px;
    vertical-align: -1px;
    border: 2px solid var(--line);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  .vol {
    display: grid;
    gap: 12px;
  }
  .big {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .value {
    font-size: 40px;
    font-weight: 700;
    line-height: 1;
  }
  .rel {
    margin-left: 6px;
  }
  .slider {
    flex-wrap: nowrap;
  }
  .slider input {
    min-width: 0;
  }
  .small {
    margin-top: 10px;
  }
  .info {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 8px 24px;
    margin: 0;
  }
  dt {
    color: var(--text-dim);
  }
  dd {
    margin: 0;
  }
</style>
