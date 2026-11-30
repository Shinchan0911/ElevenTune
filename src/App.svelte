<script lang="ts">
  import { onMount } from 'svelte';
  import { app } from './ui/app.svelte';
  import './ui/desktop.svelte';
  import './ui/autoSync.svelte';
  import Sidebar from './ui/components/Sidebar.svelte';
  import ConnectPanel from './ui/components/ConnectPanel.svelte';
  import UnsupportedScreen from './ui/components/UnsupportedScreen.svelte';
  import GuidePage from './ui/components/GuidePage.svelte';
  import SavingOverlay from './ui/components/SavingOverlay.svelte';
  import ImportDialog from './ui/components/ImportDialog.svelte';
  import ShareDialog from './ui/components/ShareDialog.svelte';
  import SavePresetDialog from './ui/components/SavePresetDialog.svelte';
  import ErrorToasts from './ui/components/ErrorToasts.svelte';
  import ConfirmDialog from './ui/components/ConfirmDialog.svelte';
  import EqPage from './ui/pages/EqPage.svelte';
  import PresetsPage from './ui/pages/PresetsPage.svelte';
  import DevicePage from './ui/pages/DevicePage.svelte';
  import SettingsPage from './ui/pages/SettingsPage.svelte';
  import { presets } from './ui/presets.svelte';
  import { readShareFromHash } from './presets/share';
  import { pageIn } from './ui/motion';

  const connected = $derived(app.status === 'connected');
  /** Trang cần thiết bị đang kết nối. */
  const needsDevice = $derived(app.tab === 'eq' || app.tab === 'tools' || app.tab === 'device');

  // Tải chậm: trang Công cụ và HID Logger chỉ nạp khi mở (đỡ RAM lúc khởi động).
  const loadTools = () => import('./ui/pages/ToolsPage.svelte');
  const loadLogger = () => import('./ui/components/LoggerPanel.svelte');

  onMount(() => {
    void app.onDevicesChanged();
    if (import.meta.env.DEV) Object.assign(window, { __etMock: () => void app.connectMock(), __et: { app, presets } });
    if (import.meta.env.DEV) {
      const q = new URLSearchParams(location.search);
      const demo = q.get('demo');
      if (demo) void import('./ui/demo').then((m) => m.runDemo(demo, q.get('lang')));
    }
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (app.saving) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);

    try {
      const shared = readShareFromHash(location.hash);
      if (shared) {
        presets.importShared(shared);
        history.replaceState(null, '', location.pathname + location.search);
      }
    } catch (err) {
      app.reportError(err);
    }

    // Ctrl+Z / Ctrl+Y ở trang EQ (bỏ qua khi đang gõ).
    const onKey = (e: KeyboardEvent) => {
      if (app.tab !== 'eq' || app.status !== 'connected') return;
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z' && !e.shiftKey) {
        e.preventDefault();
        presets.undo();
      } else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) {
        e.preventDefault();
        presets.redo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('keydown', onKey);
    };
  });
</script>

<div class="shell">
  <Sidebar />
  <main class="main" class:with-logger={app.showLogger}>
    {#key `${app.tab}|${app.showGuide}|${!!app.unsupported}|${app.status === 'connected'}`}
      <div class="view" in:pageIn>
      {#if app.showGuide}
        <div class="center"><GuidePage /></div>
      {:else if app.unsupported && needsDevice}
        <div class="center"><UnsupportedScreen device={app.unsupported} /></div>
      {:else if needsDevice && !connected}
        <div class="center"><ConnectPanel /></div>
      {:else if app.tab === 'eq'}
        <EqPage />
      {:else if app.tab === 'presets'}
        <PresetsPage />
      {:else if app.tab === 'tools'}
        {#await loadTools() then m}<m.default />{/await}
      {:else if app.tab === 'device'}
        <DevicePage />
      {:else if app.tab === 'settings'}
        <SettingsPage />
      {/if}
      </div>
    {/key}
  </main>

  {#if app.showLogger}
    {#await loadLogger() then m}<m.default />{/await}
  {/if}

  <ImportDialog />
  <ShareDialog />
  <SavePresetDialog />
  <SavingOverlay />
  <ConfirmDialog />
  <ErrorToasts />
</div>

<style>
  .shell {
    display: flex;
    height: 100vh;
  }
  .main {
    flex: 1;
    min-width: 0;
    overflow-y: auto;
    padding: 24px 28px 40px;
  }
  .main.with-logger {
    padding-bottom: 44vh;
  }
  .view {
    min-height: 100%;
  }
  .center {
    min-height: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    place-items: center;
  }
</style>
