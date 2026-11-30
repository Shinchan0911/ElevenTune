<script lang="ts">
  import { t } from '../../i18n/index.svelte';
  import { tool } from '../tools.svelte';
  import Icon, { type IconName } from '../components/Icon.svelte';
  import AutoEqTool from '../tools/AutoEqTool.svelte';
  import TasteTool from '../tools/TasteTool.svelte';

  type ToolId = 'autoeq' | 'taste';
  let open = $state<ToolId | null>(null);

  const list: { id: ToolId; icon: IconName; title: () => string; desc: () => string }[] = [
    { id: 'taste', icon: 'ab', title: () => t('tool.taste'), desc: () => t('tool.tasteDesc') },
    { id: 'autoeq', icon: 'wand', title: () => t('tool.autoeq'), desc: () => t('tool.autoeqDesc') },
  ];

  async function close() {
    if (tool.active) await tool.cancel();
    open = null;
  }
</script>

<div class="page" class:wide={open === 'autoeq'}>
  {#if open === null}
    <header class="page-head"><h1>{t('nav.tools')}</h1></header>
    <div class="cards">
      {#each list as it (it.id)}
        <button class="card tcard" onclick={() => (open = it.id)}>
          <span class="ico"><Icon name={it.icon} size={22} /></span>
          <span class="tt">{it.title()}</span>
          <span class="td">{it.desc()}</span>
        </button>
      {/each}
    </div>
  {:else}
    <header class="page-head">
      <button class="btn ghost icon" onclick={close} aria-label={t('tool.back')}><Icon name="back" /></button>
      <h1>{list.find((x) => x.id === open)?.title()}</h1>
    </header>
    {#if open === 'autoeq'}
      <AutoEqTool onclose={() => (open = null)} />
    {:else}
      <TasteTool onclose={() => (open = null)} />
    {/if}
  {/if}
</div>

<style>
  .wide {
    max-width: 1600px;
  }
  .cards {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
    gap: 12px;
  }
  .tcard {
    display: grid;
    gap: 8px;
    text-align: left;
    align-content: start;
    transition: border-color 0.12s, background 0.12s;
  }
  .tcard:hover {
    border-color: rgba(79, 209, 197, 0.45);
    background: var(--bg-hover);
  }
  .ico {
    display: grid;
    place-items: center;
    width: 42px;
    height: 42px;
    border-radius: 11px;
    background: var(--accent-soft);
    color: var(--accent);
  }
  .tt {
    font-weight: 600;
    font-size: 15px;
  }
  .td {
    color: var(--text-dim);
    font-size: 13px;
  }
</style>
