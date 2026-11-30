<script lang="ts">
  import { app } from '../app.svelte';
  import { vidPid } from '../../drivers/registry';
  import { t } from '../../i18n/index.svelte';

  const busy = $derived(app.status === 'connecting');
</script>

<section class="card panel">
  <h1>{t('conn.title')}</h1>
  <p class="dim">{app.isDesktop ? t('conn.leadDesktop') : t('conn.lead')}</p>

  {#if app.notice === 'unplugged'}
    <p class="note warn">{t('conn.unplugged')}</p>
  {/if}

  {#if !app.hidAvailable}
    <p class="note warn">{t('conn.noWebHid')}</p>
  {:else if app.isDesktop && app.known.length === 0}
    <p class="note">{t('conn.waitingDesktop')}</p>
  {/if}

  <div class="actions">
    {#if !app.isDesktop}
      <!-- Web: phải chọn thiết bị qua hộp thoại trình duyệt. Desktop: app tự dò, không cần nút. -->
      <button class="btn primary" disabled={!app.hidAvailable || busy} onclick={() => app.chooseDevice()}>
        {busy ? t('conn.connecting') : t('conn.choose')}
      </button>
    {:else if busy}
      <span class="badge accent">{t('conn.connecting')}</span>
    {/if}
  </div>

  {#if app.known.length > 0}
    <h2>{t('conn.known')}</h2>
    <ul class="known">
      {#each app.known as k (k.key)}
        <li>
          <div>
            <div class="kname">
              {k.descriptor.productName || '(?)'}
              {#if k.ident.supported}
                <span class="badge ok">{t('conn.supported')}</span>
              {:else}
                <span class="badge warn">{t('conn.notSupported')}</span>
              {/if}
            </div>
            <div class="dim small mono">{vidPid(k.descriptor)}{k.descriptor.serial ? ` · SN ${k.descriptor.serial}` : ''}</div>
          </div>
          <button class="btn small" disabled={busy} onclick={() => app.connectKnown(k)}>{t('conn.connect')}</button>
        </li>
      {/each}
    </ul>
  {/if}

  <button class="link" onclick={() => (app.showGuide = true)}>{t('conn.guideLink')} →</button>
  <p class="safety">{t('conn.safety')}</p>
</section>

<style>
  .panel {
    width: 100%;
    max-width: 520px;
    padding: 28px;
  }
  h1 {
    font-size: 22px;
    margin-bottom: 6px;
  }
  h2 {
    font-size: 13px;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--text-faint);
    margin: 24px 0 8px;
  }
  .actions {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 20px;
  }
  .note {
    padding: 10px 12px;
    border-radius: var(--radius-sm);
    font-size: 14px;
  }
  .note {
    background: var(--bg-elev);
    border: 1px solid var(--line-soft);
    color: var(--text-dim);
  }
  .note.warn {
    background: rgba(242, 193, 78, 0.08);
    border: 1px solid rgba(242, 193, 78, 0.3);
    color: var(--warn);
  }
  .known {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 8px;
  }
  .known li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 10px 12px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg-elev);
  }
  .kname {
    font-weight: 500;
    display: flex;
    gap: 8px;
    align-items: center;
    flex-wrap: wrap;
  }
  .small {
    font-size: 12px;
  }
  .link {
    margin-top: 20px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent);
    font-size: 14px;
  }
  .link:hover {
    text-decoration: underline;
  }
  .safety {
    margin: 12px 0 0;
    font-size: 12px;
    color: var(--text-faint);
  }
</style>
