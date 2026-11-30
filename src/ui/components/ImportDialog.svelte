<script lang="ts">
  import { presets } from '../presets.svelte';
  import { t } from '../../i18n/index.svelte';
  import { DESCRIPTION_MAX } from '../../presets/model';
  import Modal from './Modal.svelte';
  import MiniCurve from './MiniCurve.svelte';

  const d = $derived(presets.importDraft);
  let name = $state('');
  let description = $state('');
  let busy = $state(false);

  $effect(() => {
    if (d?.kind === 'eq') {
      name = d.name;
      description = d.description;
    }
  });

  async function confirm(apply: boolean) {
    busy = true;
    await presets.confirmImport(name, description, apply);
    busy = false;
  }
</script>

{#if d}
  <Modal title={t('imp.title')} onclose={() => (presets.importDraft = null)} wide>
    {#if d.kind === 'json'}
      <p>{t('imp.jsonCount', { n: d.presets.length })}</p>
      <ul class="names">
        {#each d.presets.slice(0, 20) as p (p.id)}<li>{p.name}</li>{/each}
        {#if d.presets.length > 20}<li class="dim">…</li>{/if}
      </ul>
    {:else}
      <label class="lf">
        <span>{t('imp.name')}</span>
        <input type="text" bind:value={name} maxlength="80" />
      </label>
      <label class="lf">
        <span>{t('imp.description')}</span>
        <textarea rows="2" bind:value={description} maxlength={DESCRIPTION_MAX} placeholder={t('imp.descriptionHint')}></textarea>
      </label>

      <div class="preview"><MiniCurve bands={d.fit.bands} compare={d.fit.reduced ? d.original : null} height={100} /></div>
      <div class="facts">
        <span>{t('imp.bands', { from: d.fit.originalCount, to: d.fit.bands.length })}</span>
        <span>{t('imp.pregain', { db: d.pregain.toFixed(1) })}</span>
        {#if d.fit.reduced}
          <span class:warn={d.fit.maxDb > 2}>{t('imp.error', { rms: d.fit.rmsDb.toFixed(2), max: d.fit.maxDb.toFixed(1) })}</span>
        {/if}
      </div>
      {#if d.fit.reduced}
        <p class="dim small">{t('imp.reducedNote')}</p>
      {/if}
      {#if d.warnings.length}
        <ul class="warns">
          {#each d.warnings as w, i (i)}<li>{w}</li>{/each}
        </ul>
      {/if}
    {/if}

    <div class="actions">
      <button class="btn" disabled={busy} onclick={() => (presets.importDraft = null)}>{t('imp.cancel')}</button>
      <button class="btn" disabled={busy} onclick={() => confirm(false)}>{t('imp.save')}</button>
      <button class="btn primary" disabled={busy || !presets.canApply} title={presets.canApply ? '' : t('pre.needDevice')} onclick={() => confirm(true)}>
        {t('imp.saveApply')}
      </button>
    </div>
  </Modal>
{/if}

<style>
  .lf {
    display: grid;
    gap: 4px;
    font-size: 13px;
    color: var(--text-dim);
  }
  textarea {
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    resize: vertical;
  }
  input {
    height: 36px;
    padding: 0 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--text);
    font: inherit;
  }
  .preview {
    padding: 10px 12px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    font-size: 13px;
    font-family: var(--mono);
    color: var(--text-dim);
  }
  .warn {
    color: var(--warn);
  }
  .warns {
    margin: 0;
    padding-left: 18px;
    font-size: 13px;
    color: var(--warn);
  }
  .names {
    margin: 0;
    padding-left: 18px;
    max-height: 200px;
    overflow: auto;
    font-size: 14px;
  }
  .small {
    font-size: 12px;
    margin: 0;
  }
  p {
    margin: 0;
  }
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }
</style>
