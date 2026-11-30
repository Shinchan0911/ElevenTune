<script lang="ts">
  import type { Snippet } from 'svelte';
  import { t } from '../../i18n/index.svelte';

  let { title, onclose, children, wide = false }: { title: string; onclose: () => void; children: Snippet; wide?: boolean } = $props();

  let box: HTMLDivElement | undefined = $state();
  $effect(() => {
    box?.querySelector<HTMLElement>('input, button, textarea, select')?.focus();
  });
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && onclose()} />

<div class="backdrop" role="presentation" onclick={(e) => e.target === e.currentTarget && onclose()}>
  <div class="card modal" class:wide role="dialog" aria-modal="true" aria-label={title} bind:this={box}>
    <header>
      <h2>{title}</h2>
      <button class="btn ghost small" onclick={onclose} aria-label={t('err.close')}>✕</button>
    </header>
    {@render children()}
  </div>
</div>

<style>
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 55;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgba(5, 7, 10, 0.7);
    overflow-y: auto;
    animation: fade 0.14s ease-out;
  }
  @keyframes fade {
    from {
      opacity: 0;
    }
  }
  @keyframes pop {
    from {
      transform: translateY(8px) scale(0.98);
      opacity: 0;
    }
  }
  .modal {
    width: 100%;
    max-width: 480px;
    display: grid;
    gap: 14px;
    min-width: 0;
    animation: pop 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .modal.wide {
    max-width: 680px;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
  }
  h2 {
    font-size: 18px;
  }
</style>
