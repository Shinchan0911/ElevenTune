<script lang="ts">
  import { presets } from '../presets.svelte';
  import { app } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import { DESCRIPTION_MAX } from '../../presets/model';
  import Modal from './Modal.svelte';
  import MiniCurve from './MiniCurve.svelte';

  let name = $state('');
  let description = $state('');

  // Mỗi lần mở: xoá nội dung cũ.
  $effect(() => {
    if (presets.saveDialogOpen) {
      name = '';
      description = '';
    }
  });
</script>

{#if presets.saveDialogOpen && app.eq}
  <Modal title={t('pre.saveTitle')} onclose={() => (presets.saveDialogOpen = false)}>
    <div class="preview"><MiniCurve bands={app.eq.bands} height={64} /></div>
    <form
      class="form"
      onsubmit={(e) => {
        e.preventDefault();
        void presets.saveCurrent(name, description);
      }}
    >
      <label class="lf">
        <span>{t('imp.name')}</span>
        <input type="text" bind:value={name} maxlength="80" required placeholder={t('pre.namePh')} />
      </label>
      <label class="lf">
        <span>{t('imp.description')}</span>
        <textarea rows="3" bind:value={description} maxlength={DESCRIPTION_MAX} placeholder={t('imp.descriptionHint')}></textarea>
      </label>
      <div class="actions">
        <button type="button" class="btn" onclick={() => (presets.saveDialogOpen = false)}>{t('imp.cancel')}</button>
        <button type="submit" class="btn primary" disabled={!name.trim()}>{t('imp.save')}</button>
      </div>
    </form>
  </Modal>
{/if}

<style>
  .preview {
    padding: 10px 12px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg);
  }
  .form {
    display: grid;
    gap: 10px;
  }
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
  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
</style>
