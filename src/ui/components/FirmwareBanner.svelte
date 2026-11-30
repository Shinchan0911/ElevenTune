<script lang="ts">
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import { TESTED_FIRMWARE } from '../../drivers/fiioJa11/versions';

  const testedList = TESTED_FIRMWARE.map((f) => f.label).join(', ');

  function unlock() {
    if (confirm(t('fw.unlockConfirm'))) app.confirmUntestedFirmware();
  }
</script>

{#if app.firmware}
  {#if app.firmware.kind !== 'tested'}
    <div class="banner warn" role="status">
      <div class="body">
        <strong>
          {app.firmware.kind === 'untested'
            ? t('fw.untestedTitle', { v: app.firmware.version })
            : t('fw.unreadableTitle')}
        </strong>
        <p>
          {app.firmware.kind === 'untested' ? t('fw.untestedBody', { list: testedList }) : t('fw.unreadableBody')}
        </p>
        {#if !app.readOnly}
          <p class="unlocked">{t('fw.unlocked')}</p>
        {/if}
      </div>
      <div class="actions">
        {#if app.firmware.kind !== 'unreadable' && app.readOnly}
          <button class="btn small" onclick={unlock}>{t('fw.unlock')}</button>
        {:else if app.firmware.kind !== 'unreadable'}
          <button class="btn small" onclick={() => app.setReadOnly(true)}>{t('fw.relock')}</button>
        {/if}
      </div>
    </div>
  {/if}
{/if}

<style>
  .banner {
    display: flex;
    gap: 16px;
    align-items: flex-start;
    justify-content: space-between;
    padding: 14px 16px;
    border-radius: var(--radius);
    border: 1px solid;
    flex-wrap: wrap;
  }
  .banner.warn {
    border-color: rgba(242, 193, 78, 0.35);
    background: rgba(242, 193, 78, 0.07);
  }
  .body {
    flex: 1 1 320px;
  }
  strong {
    color: var(--warn);
  }
  p {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--text-dim);
  }
  .unlocked {
    color: var(--danger);
  }
</style>
