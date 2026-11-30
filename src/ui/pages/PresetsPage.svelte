<script lang="ts">
  import { AppError } from '../../i18n/errors';
  import { presets } from '../presets.svelte';
  import { app } from '../app.svelte';
  import { i18n, t } from '../../i18n/index.svelte';
  import { toJson } from '../../presets/formats';
  import { DESCRIPTION_MAX, type Preset } from '../../presets/model';
  import { downloadText } from '../download';
  import MiniCurve from '../components/MiniCurve.svelte';
  import Icon from '../components/Icon.svelte';
  import { ask } from '../confirm.svelte';

  let query = $state('');
  let pasteOpen = $state(false);
  let pasteText = $state('');
  let editing = $state<string | null>(null);
  let editName = $state('');
  let editDescription = $state('');
  let fileInput: HTMLInputElement | undefined = $state();

  const shown = $derived(
    presets.list.filter((p) => {
      const q = query.trim().toLowerCase();
      return !q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q);
    }),
  );


  async function onFiles(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (file.size > 512 * 1024) {
      app.reportError(new AppError('err.fileTooBig', { name: file.name }));
      return;
    }
    presets.importText(await file.text(), file.name);
  }

  function startEdit(p: Preset) {
    editing = p.id;
    editName = p.name;
    editDescription = p.description;
  }

  async function saveEdit(id: string) {
    await presets.updateMeta(id, editName, editDescription);
    editing = null;
  }

  async function remove(p: Preset) {
    const ok = await ask({ title: t('pre.deleteTitle'), message: t('pre.confirmDelete', { name: p.name }), confirm: t('pre.delete'), danger: true });
    if (ok) void presets.remove(p.id);
  }

  const fmtDate = (ms: number) => new Date(ms).toLocaleDateString(i18n.locale);
</script>

<div class="page">
  <header class="page-head">
    <h1>{t('nav.presets')}</h1>
    <button class="btn small" onclick={() => fileInput?.click()}><Icon name="upload" size={16} />{t('pre.importFile')}</button>
    <input bind:this={fileInput} type="file" accept=".txt,.json,text/plain,application/json" hidden onchange={onFiles} />
    <button class="btn small" class:on={pasteOpen} onclick={() => (pasteOpen = !pasteOpen)}>{t('pre.paste')}</button>
    <button class="btn small ghost" disabled={presets.list.length === 0} onclick={() => downloadText('eleventune-presets.json', toJson(presets.list), 'application/json')} title={t('pre.exportAll')}>
      <Icon name="download" size={16} />
    </button>
    <button class="btn small primary" disabled={!app.eq} onclick={() => (presets.saveDialogOpen = true)}><Icon name="plus" size={16} />{t('pre.saveCurrent')}</button>
  </header>

  <section class="card">
    {#if pasteOpen}
      <div class="paste">
        <textarea bind:value={pasteText} rows="7" placeholder={t('pre.pasteHint')}></textarea>
        <div class="row">
          <button
            class="btn small primary"
            disabled={!pasteText.trim()}
            onclick={() => {
              presets.importText(pasteText, '', 'paste');
              pasteText = '';
              pasteOpen = false;
            }}
          >
            {t('pre.pasteGo')}
          </button>
        </div>
      </div>
    {/if}
    <div class="card-head"><h2>{t('pre.mine')}</h2></div>
    <div class="filters">
      <input class="search" type="search" bind:value={query} placeholder={t('pre.search')} />
    </div>

    {#if presets.list.length === 0}
      <p class="empty">{t('pre.empty')}</p>
    {:else if shown.length === 0}
      <p class="empty">{t('pre.noMatch')}</p>
    {:else}
      <ul class="list">
        {#each shown as p (p.id)}
          <li class="item" class:inuse={presets.currentId === p.id}>
            <MiniCurve bands={p.bands} height={44} />
            <div class="meta">
              {#if editing === p.id}
                <form
                  class="edit"
                  onsubmit={(e) => {
                    e.preventDefault();
                    void saveEdit(p.id);
                  }}
                >
                  <input type="text" bind:value={editName} maxlength="80" aria-label={t('imp.name')} />
                  <textarea rows="2" bind:value={editDescription} maxlength={DESCRIPTION_MAX} placeholder={t('imp.descriptionHint')} aria-label={t('imp.description')}></textarea>
                  <div class="row">
                    <button type="submit" class="btn small primary">{t('imp.save')}</button>
                    <button type="button" class="btn small" onclick={() => (editing = null)}>{t('imp.cancel')}</button>
                  </div>
                </form>
              {:else}
                <div class="name">{p.name}</div>
                {#if p.description}<div class="desc">{p.description}</div>{/if}
                <div class="sub">
                  <span class="dim">{t('pre.pregainShort', { db: p.pregain.toFixed(1) })} · {fmtDate(p.updatedAt)}</span>
                </div>
              {/if}
            </div>
            {#if editing !== p.id}
              <div class="btns">
                {#if presets.currentId === p.id}
                  <span class="using"><Icon name="check" size={14} />{t('pre.inUse')}</span>
                {:else}
                  <button class="btn small primary" disabled={!presets.canApply} title={presets.canApply ? t('pre.applyHelp') : t('pre.needDevice')} onclick={() => presets.apply(p, { stay: true })}>
                    {t('pre.apply')}
                  </button>
                {/if}
                <button class="btn small" onclick={() => (presets.shareTarget = { name: p.name, description: p.description, pregain: p.pregain, bands: p.bands })}>{t('pre.share')}</button>
                <button class="btn small ghost" onclick={() => startEdit(p)}>{t('pre.edit')}</button>
                <button class="btn small ghost danger" onclick={() => remove(p)}>{t('pre.delete')}</button>
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if presets.storeKind === 'memory'}
      <p class="warnline">{t('pre.memoryOnly')}</p>
    {/if}
  </section>
</div>

<style>
  .item {
    transition: border-color 0.25s, background-color 0.25s;
  }
  .item.inuse {
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .using {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--accent);
    border-radius: var(--radius-sm);
    color: var(--accent);
    font-size: 13px;
    font-weight: 600;
  }
  .paste {
    margin-bottom: 16px;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .btn.on {
    border-color: var(--accent);
    color: var(--accent);
  }
  .small {
    font-size: 13px;
  }
  .paste {
    display: grid;
    gap: 8px;
    margin-top: 12px;
  }
  textarea,
  input[type='text'],
  .search {
    width: 100%;
    min-width: 0;
    padding: 8px 10px;
    border-radius: var(--radius-sm);
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: 14px;
  }
  textarea {
    font-family: var(--mono);
    font-size: 12px;
    resize: vertical;
  }
  .filters {
    display: grid;
    gap: 10px;
    margin-bottom: 12px;
  }
  .list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .item {
    display: grid;
    grid-template-columns: 140px minmax(0, 1fr) auto;
    gap: 14px;
    align-items: center;
    padding: 10px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg-elev);
  }
  .name {
    font-weight: 600;
    overflow-wrap: anywhere;
  }
  .desc {
    margin-top: 3px;
    font-size: 13px;
    color: var(--text-dim);
    white-space: pre-line;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }
  .sub {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    align-items: center;
    font-size: 12px;
    margin-top: 4px;
  }
  .btns {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
  .danger {
    color: var(--danger);
  }
  .edit {
    display: grid;
    gap: 6px;
  }
  .empty {
    margin: 20px 0;
    text-align: center;
    color: var(--text-faint);
  }
  .warnline {
    margin: 12px 0 0;
    font-size: 13px;
    color: var(--warn);
  }
  @media (max-width: 720px) {
    .item {
      grid-template-columns: 1fr;
    }
    .btns {
      justify-content: flex-start;
    }
  }
</style>
