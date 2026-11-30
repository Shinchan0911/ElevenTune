<script lang="ts">
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';

  // Nhãn nhỏ cạnh đồ thị, chỉ hiện khi hệ số khác 1.0.
  const n = $derived(app.deviceSettings.freqFactor);
</script>

{#if n !== 1}
  <button class="badge warn label" onclick={() => (app.tab = 'settings')} title={t('factor.title')}>
    {t('factor.applied', { n })}
  </button>
{/if}

<style>
  .label {
    background: none;
    cursor: pointer;
    font-family: var(--font);
  }
</style>
