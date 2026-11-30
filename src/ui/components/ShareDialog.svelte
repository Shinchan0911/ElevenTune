<script lang="ts">
  import { AppError } from '../../i18n/errors';
  import { presets } from '../presets.svelte';
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import { toShareCode } from '../../presets/share';
  import { toApo, toJson } from '../../presets/formats';
  import { newId } from '../../presets/model';
  import { downloadText } from '../download';
  import Modal from './Modal.svelte';

  const target = $derived(presets.shareTarget);
  const code = $derived(target ? toShareCode(target) : '');
  let copied = $state(false);

  const safeName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 60) || 'preset';

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      copied = true;
      setTimeout(() => (copied = false), 1800);
    } catch (err) {
      app.reportError(new AppError('err.copyFail', {}, err));
    }
  }
</script>

{#if target}
  <Modal title={t('share.title', { name: target.name })} onclose={() => (presets.shareTarget = null)} wide>
    <p class="dim small">{t('share.lead')}</p>
    <textarea readonly rows="4" value={code} onfocus={(e) => (e.currentTarget as HTMLTextAreaElement).select()} aria-label={t('share.code')}></textarea>
    <div class="row">
      <button class="btn primary" onclick={copy}>{copied ? t('cap.copied') : t('share.copyCode')}</button>
    </div>
    <p class="dim small">{t('share.howToPaste')}</p>
    <div class="row files">
      <button class="btn small" onclick={() => downloadText(`${safeName(target.name)} ParametricEQ.txt`, toApo(target.name, target.pregain, target.bands))}>
        {t('share.apo')}
      </button>
      <button
        class="btn small"
        onclick={() =>
          downloadText(
            `${safeName(target.name)}.eleventune.json`,
            toJson([{ id: newId(), name: target.name, description: target.description ?? '', pregain: target.pregain, bands: target.bands, createdAt: Date.now(), updatedAt: Date.now() }]),
            'application/json',
          )}
      >
        {t('share.json')}
      </button>
    </div>
  </Modal>
{/if}

<style>
  textarea {
    width: 100%;
    min-width: 0;
    padding: 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--text);
    font-family: var(--mono);
    font-size: 12px;
    word-break: break-all;
    resize: none;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .small {
    font-size: 12px;
    margin: 0;
  }
  p {
    margin: 0;
  }
</style>
