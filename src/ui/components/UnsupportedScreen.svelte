<script lang="ts">
  import { app, type UnsupportedDevice } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import { vidPid } from '../../drivers/registry';

  let { device }: { device: UnsupportedDevice } = $props();
</script>

<section class="card panel">
  <span class="badge warn">{t('conn.notSupported')}</span>
  <h1>{t('unsup.title')}</h1>
  <p class="dim">{t('unsup.lead')}</p>

  <dl>
    <dt>{t('unsup.detected')}</dt>
    <dd>
      {device.descriptor.productName || '(?)'} · <span class="mono">{vidPid(device.descriptor)}</span>
    </dd>
    <dt>{t('unsup.reason')}</dt>
    <dd>{device.ident.message}</dd>
  </dl>

  {#if device.ident.reason === 'ktmicro-stock'}
    <p class="dim">{t('unsup.ktmicro')}</p>
  {/if}

  <p class="safe">✓ {t('unsup.noCommands')}</p>

  <div class="actions">
    <button class="btn primary" onclick={() => (app.showGuide = true)}>{t('conn.guideLink')}</button>
    <button class="btn" onclick={() => app.closeUnsupported()}>{t('unsup.back')}</button>
  </div>
</section>

<style>
  .panel {
    width: 100%;
    max-width: 560px;
    padding: 28px;
    display: grid;
    gap: 10px;
    justify-items: start;
  }
  h1 {
    font-size: 22px;
  }
  p {
    margin: 0;
  }
  dl {
    display: grid;
    grid-template-columns: max-content 1fr;
    gap: 6px 16px;
    margin: 6px 0;
    font-size: 14px;
  }
  dt {
    color: var(--text-dim);
  }
  dd {
    margin: 0;
  }
  .safe {
    color: var(--ok);
    font-size: 14px;
  }
  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 8px;
  }
</style>
