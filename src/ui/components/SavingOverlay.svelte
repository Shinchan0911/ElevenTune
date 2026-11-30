<script lang="ts">
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import type { Key } from '../../i18n/index.svelte';
</script>

{#if app.saving}
  <div class="overlay" role="alertdialog" aria-live="assertive" aria-label={t(`restart.${app.savingKind}` as Key)}>
    <div class="card box">
      {#if app.saving === 'needUser'}
        <div class="done" aria-hidden="true">✓</div>
        <h2>{app.savingKind === 'save' ? t('save.needUserTitle') : t(`restart.${app.savingKind}` as Key)}</h2>
        <p>{app.isDesktop ? t('save.needUserDesktop') : t('save.needUser')}</p>
        {#if !app.isDesktop}<p class="dim small">{t('save.needUserWhy')}</p>{/if}
        <div class="actions">
          <button class="btn primary" onclick={() => app.reconnectAfterSaveByUser()}>{t('save.reconnect')}</button>
          <button class="btn ghost" onclick={() => app.closeSaveOverlay()}>{t('save.later')}</button>
        </div>
      {:else}
        <div class="spinner" aria-hidden="true"></div>
        <h2>{t(`restart.${app.savingKind}` as Key)}</h2>
        <p>{app.savingKind !== 'save' && app.saving === 'waiting' ? t('restart.waiting') : t(`save.${app.saving}` as Key)}</p>
        <p class="dim small">{t('save.dontUnplug')}</p>
      {/if}
    </div>
  </div>
{/if}

<style>
  .overlay {
    animation: ov-fade 0.16s ease-out;
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgba(5, 7, 10, 0.72);
    backdrop-filter: blur(2px);
    z-index: 60;
    padding: 16px;
  }
  .box {
    max-width: 420px;
    text-align: center;
    display: grid;
    justify-items: center;
    gap: 8px;
  }
  h2 {
    font-size: 18px;
  }
  p {
    margin: 0;
  }
  .small {
    font-size: 13px;
  }
  .done {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    background: rgba(95, 211, 141, 0.15);
    color: var(--ok);
    font-weight: 700;
  }
  .actions {
    display: flex;
    gap: 8px;
    margin-top: 8px;
    flex-wrap: wrap;
    justify-content: center;
  }
  .spinner {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    border: 3px solid var(--line);
    border-top-color: var(--accent);
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
  @keyframes ov-fade {
    from {
      opacity: 0;
    }
  }
</style>
