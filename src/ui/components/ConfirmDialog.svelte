<script lang="ts">
  import { confirmState } from '../confirm.svelte';
  import { t } from '../../i18n/index.svelte';

  const c = $derived(confirmState.current);
  let okBtn: HTMLButtonElement | undefined = $state();

  $effect(() => {
    if (c) okBtn?.focus();
  });
</script>

<svelte:window onkeydown={(e) => c && e.key === 'Escape' && confirmState.answer(false)} />

{#if c}
  <div class="backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && confirmState.answer(false)}>
    <div class="card box" role="alertdialog" aria-modal="true" aria-labelledby="cf-title" aria-describedby="cf-msg">
      <h2 id="cf-title">{c.title}</h2>
      <p id="cf-msg" class="dim">{c.message}</p>
      {#if c.note}<p class="note">{c.note}</p>{/if}
      <div class="actions">
        <button class="btn" onclick={() => confirmState.answer(false)}>{t('confirm.cancel')}</button>
        <button bind:this={okBtn} class="btn primary" class:danger={c.danger} onclick={() => confirmState.answer(true)}>{c.confirm}</button>
      </div>
    </div>
  </div>
{/if}

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgba(5, 7, 10, 0.65);
    animation: fade 0.12s ease-out;
  }
  .box {
    width: 100%;
    max-width: 420px;
    display: grid;
    gap: 12px;
    animation: pop 0.14s ease-out;
  }
  h2 {
    font-size: 17px;
  }
  p {
    margin: 0;
    line-height: 1.5;
  }
  .note {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    background: rgba(242, 193, 78, 0.08);
    border: 1px solid rgba(242, 193, 78, 0.3);
    color: var(--warn);
    font-size: 13px;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin-top: 4px;
  }
  .btn.primary.danger {
    background: var(--danger);
    border-color: var(--danger);
    color: #fff;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @keyframes pop {
    from {
      transform: scale(0.96);
      opacity: 0;
    }
  }
</style>
