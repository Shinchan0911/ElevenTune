<script lang="ts">
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import { fadeOut, toastIn } from '../motion';
</script>

{#if app.errors.length > 0}
  <div class="toasts" role="alert">
    {#each app.errors as e (e.id)}
      <div class="toast" in:toastIn out:fadeOut>
        <div>
          <strong>{t('err.title')}</strong>
          <p>{e.message}</p>
        </div>
        <button class="btn ghost small" onclick={() => app.dismissError(e.id)}>{t('err.close')}</button>
      </div>
    {/each}
  </div>
{/if}

<style>
  .toasts {
    position: fixed;
    right: 16px;
    bottom: 16px;
    left: 16px;
    display: grid;
    gap: 8px;
    justify-items: end;
    pointer-events: none;
    z-index: 50;
  }
  .toast {
    pointer-events: auto;
    display: flex;
    gap: 12px;
    align-items: flex-start;
    max-width: 440px;
    padding: 12px 12px 12px 16px;
    border-radius: var(--radius-sm);
    background: #2a1516;
    border: 1px solid rgba(242, 112, 107, 0.45);
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
  }
  strong {
    color: var(--danger);
    font-size: 13px;
  }
  p {
    margin: 2px 0 0;
    font-size: 14px;
  }
</style>
