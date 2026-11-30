<script lang="ts">
  import { app } from '../app.svelte';
  import { ISSUES_URL, openLink, RELEASES_URL, REPO_URL } from '../links';
  import Icon from '../components/Icon.svelte';
  import { desktop } from '../desktop.svelte';
  import { i18n, LOCALES, setLocale, t } from '../../i18n/index.svelte';
  import { clampFactor, FREQ_FACTOR_DEFAULT, FREQ_FACTOR_MAX, FREQ_FACTOR_MIN, FREQ_FACTOR_PRESETS } from '../../profiles/deviceSettings';

  const factor = $derived(app.deviceSettings.freqFactor);
  const isPreset = $derived((FREQ_FACTOR_PRESETS as readonly number[]).includes(factor));
  let customOpen = $state(false);
  const showCustom = $derived(customOpen || !isPreset);
  let customValue = $state<number | null>(null);

  $effect(() => {
    if (!isPreset) customValue = factor;
  });

  function applyCustom() {
    const c = clampFactor(customValue ?? NaN);
    customValue = c;
    app.setFreqFactor(c);
  }

  const checked = (e: Event) => (e.currentTarget as HTMLInputElement).checked;
</script>

<div class="page narrow">
  <header class="page-head"><h1>{t('nav.settings')}</h1></header>

  <section class="card">
    <div class="card-head"><h2>{t('settings.general')}</h2></div>
    <div class="setting">
      <div><div class="label">{t('settings.language')}</div></div>
      <select class="field lang" value={i18n.locale} onchange={(e) => setLocale((e.currentTarget as HTMLSelectElement).value)} aria-label={t('settings.language')}>
        {#each LOCALES as l (l.code)}
          <option value={l.code}>{l.name}</option>
        {/each}
      </select>
    </div>
    {#if desktop.available}
      <div class="setting">
        <div>
          <div class="label">{t('settings.autostart')}</div>
          <div class="desc">{t('settings.autostartDesc')}</div>
        </div>
        <label class="toggle"><input type="checkbox" checked={desktop.autostart} onchange={(e) => desktop.setAutostart(checked(e))} /><span></span></label>
      </div>
      {#if desktop.autostart}
        <div class="setting sub">
          <div><div class="label">{t('settings.autostartMode')}</div></div>
          <div class="seg" role="radiogroup" aria-label={t('settings.autostartMode')}>
            <button role="radio" aria-checked={desktop.autostartHidden} class:on={desktop.autostartHidden} onclick={() => desktop.setAutostart(true, true)}>{t('settings.autostartHidden')}</button>
            <button role="radio" aria-checked={!desktop.autostartHidden} class:on={!desktop.autostartHidden} onclick={() => desktop.setAutostart(true, false)}>{t('settings.autostartShow')}</button>
          </div>
        </div>
      {/if}
      <div class="setting">
        <div>
          <div class="label">{t('settings.tray')}</div>
          <div class="desc">{t('settings.trayDesc')}</div>
        </div>
        <label class="toggle"><input type="checkbox" checked={desktop.closeToTray} onchange={(e) => desktop.setCloseToTray(checked(e))} /><span></span></label>
      </div>
    {/if}
  </section>

  <section class="card">
    <div class="card-head"><h2>{t('settings.advanced')}</h2></div>
    <div class="setting col">
      <div>
        <div class="label">{t('factor.title')}</div>
        <div class="desc">{t('factor.desc')}</div>
      </div>
      <div class="row">
        <div class="seg" role="radiogroup" aria-label={t('factor.title')}>
          {#each FREQ_FACTOR_PRESETS as p (p)}
            <button role="radio" aria-checked={!showCustom && factor === p} class:on={!showCustom && factor === p} onclick={() => { customOpen = false; app.setFreqFactor(p); }}>
              ×{p}{p === FREQ_FACTOR_DEFAULT ? ` (${t('factor.default')})` : ''}
            </button>
          {/each}
          <button role="radio" aria-checked={showCustom} class:on={showCustom} onclick={() => { customOpen = true; customValue = factor; }}>{t('factor.custom')}</button>
        </div>
        {#if showCustom}
          <input class="field num" type="number" min={FREQ_FACTOR_MIN} max={FREQ_FACTOR_MAX} step="0.01" bind:value={customValue} onchange={applyCustom} aria-label={t('factor.custom')} />
          <span class="faint small">{t('factor.range', { min: FREQ_FACTOR_MIN.toFixed(1), max: FREQ_FACTOR_MAX.toFixed(1) })}</span>
        {/if}
      </div>
    </div>
    <div class="setting">
      <div>
        <div class="label">{t('settings.dev')}</div>
        <div class="desc">{t('settings.devDesc')}</div>
      </div>
      <label class="toggle"><input type="checkbox" checked={app.experimental} onchange={(e) => app.setExperimental(checked(e))} /><span></span></label>
    </div>
    {#if app.experimental}
      <div class="setting">
        <div>
          <div class="label">{t('log.title')}</div>
          <div class="desc">{t('settings.loggerDesc')}</div>
        </div>
        <button class="btn small" class:primary={!app.showLogger} onclick={() => (app.showLogger = !app.showLogger)}>
          {app.showLogger ? t('log.close') : t('settings.openLogger')}{app.liveLog.length ? ` · ${app.liveLog.length}` : ''}
        </button>
      </div>
    {/if}
  </section>

  <section class="card about">
    <div class="card-head"><h2>{t('about.title')}</h2><span class="faint small">v{__APP_VERSION__}</span></div>
    <p>{t('about.body')}</p>
    <div class="row links">
      <button class="btn small" onclick={() => openLink(REPO_URL)}><Icon name="github" size={16} />GitHub</button>
      <button class="btn small" onclick={() => openLink(RELEASES_URL)}><Icon name="download" size={16} />{t('about.releases')}</button>
      <button class="btn small ghost" onclick={() => openLink(ISSUES_URL)}>{t('about.issues')}</button>
    </div>
    <p class="dim small">{t('about.credits')}</p>
    <p class="small">{t('footer.independent')}</p>
    <div><button class="btn small" onclick={() => (app.showGuide = true)}>{t('conn.guideLink')}</button></div>
  </section>
</div>

<style>
  .narrow {
    max-width: 760px;
  }
  .col {
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
  }
  .num {
    width: 90px;
  }
  .sub {
    padding-left: 18px;
    border-top: 0;
  }
  .lang {
    min-width: 170px;
  }
  .about {
    display: grid;
    gap: 8px;
  }
  .links {
    gap: 8px;
    flex-wrap: wrap;
  }
  .about .card-head {
    margin-bottom: 4px;
  }
</style>
