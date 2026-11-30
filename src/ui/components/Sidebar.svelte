<script lang="ts">
  import { app, type Tab } from '../app.svelte';
  import { t } from '../../i18n/index.svelte';
  import Icon, { type IconName } from './Icon.svelte';

  const items: { id: Tab; icon: IconName; label: () => string }[] = [
    { id: 'eq', icon: 'eq', label: () => t('nav.eq') },
    { id: 'presets', icon: 'presets', label: () => t('nav.presets') },
    { id: 'tools', icon: 'tools', label: () => t('nav.tools') },
    { id: 'device', icon: 'device', label: () => t('nav.device') },
  ];

  const connected = $derived(app.status === 'connected');
</script>

<aside class="side">
  <div class="brand">
    <svg class="logo" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="var(--accent-soft)" />
      <path d="M5 19 C9 19 10 9 14 9 S19 23 23 23 S26 14 27 14" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" />
    </svg>
    <span class="name">ElevenTune</span>
  </div>

  <nav aria-label="Main">
    {#each items as it (it.id)}
      <button class="item" class:on={app.tab === it.id} aria-current={app.tab === it.id ? 'page' : undefined} onclick={() => (app.tab = it.id)}>
        <Icon name={it.icon} />
        <span>{it.label()}</span>
      </button>
    {/each}
  </nav>

  <div class="bottom">
    <button class="status" onclick={() => (app.tab = 'device')} title={app.info?.name ?? ''}>
      <span class="dot" class:ok={connected && !app.noReply} class:warn={app.noReply || app.status === 'connecting'}></span>
      <span class="st">
        <span class="st-name">{connected ? (app.info?.name ?? 'JA11') : t('side.noDevice')}</span>
        <span class="st-sub">
          {#if app.status === 'connecting'}{t('conn.connecting')}
          {:else if connected}{app.info?.firmwareVersion ? `FW ${app.info.firmwareVersion}` : ''}
          {:else}{t('side.plugIn')}{/if}
        </span>
      </span>
    </button>
    <button class="item" class:on={app.tab === 'settings'} onclick={() => (app.tab = 'settings')}>
      <Icon name="settings" />
      <span>{t('nav.settings')}</span>
    </button>
  </div>
</aside>

<style>
  .side {
    display: flex;
    flex-direction: column;
    width: 212px;
    flex: none;
    padding: 16px 10px 12px;
    background: var(--bg-side);
    border-right: 1px solid var(--line-soft);
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 0 8px 20px;
  }
  .logo {
    width: 28px;
    height: 28px;
  }
  .name {
    font-weight: 700;
    font-size: 15px;
    letter-spacing: -0.01em;
  }
  nav {
    display: grid;
    gap: 2px;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 11px;
    height: 38px;
    padding: 0 10px;
    border: 0;
    border-radius: var(--radius-sm);
    background: none;
    color: var(--text-dim);
    font-weight: 500;
    text-align: left;
    transition: background-color 0.15s, color 0.15s;
  }
  .item:hover {
    background: var(--bg-hover);
    color: var(--text);
  }
  .item.on {
    background: var(--accent-soft);
    color: var(--accent);
  }
  .bottom {
    margin-top: auto;
    display: grid;
    gap: 6px;
  }
  .status {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px;
    border: 1px solid var(--line-soft);
    border-radius: var(--radius-sm);
    background: var(--bg-elev);
    text-align: left;
  }
  .status:hover {
    border-color: var(--line);
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--text-faint);
    flex: none;
  }
  .dot.ok {
    background: var(--ok);
    box-shadow: 0 0 0 3px rgba(95, 211, 141, 0.15);
  }
  .dot.warn {
    background: var(--warn);
    animation: pulse 1.2s ease-in-out infinite;
  }
  @keyframes pulse {
    50% {
      box-shadow: 0 0 0 4px rgba(242, 193, 78, 0.25);
      opacity: 0.6;
    }
  }
  .st {
    display: grid;
    min-width: 0;
    flex: 1;
  }
  .st-name {
    font-size: 13px;
    font-weight: 500;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .st-sub {
    font-size: 11.5px;
    color: var(--text-faint);
    white-space: nowrap;
  }
  @media (max-width: 900px) {
    .side {
      width: 64px;
    }
    .name,
    .item span,
    .st {
      display: none;
    }
    .item,
    .status {
      justify-content: center;
    }
    .brand {
      justify-content: center;
      padding: 0 0 20px;
    }
  }
</style>
