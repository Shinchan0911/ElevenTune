/**
 * Tuỳ chọn riêng của bản desktop: khởi động cùng Windows, đóng cửa sổ = thu xuống khay.
 * Bản web: không có (isTauri() = false) → ẩn các mục này.
 */
import { isTauri } from '../transport/TauriHidTransport';
import { app } from './app.svelte';
import { presets } from './presets.svelte';
import { t } from '../i18n/index.svelte';

const KEY_TRAY = 'eleventune.closeToTray';

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

function loadTray(): boolean {
  try {
    return localStorage.getItem(KEY_TRAY) !== '0';
  } catch {
    return true;
  }
}

class DesktopState {
  readonly available = isTauri();
  autostart = $state(false);
  /** Khởi động cùng Windows: chạy ẩn ở khay (true) hay hiện cửa sổ (false). */
  autostartHidden = $state(true);
  closeToTray = $state(loadTray());

  async init() {
    if (!this.available) return;
    // Thoát app (menu khay, hoặc bấm X khi tắt "thu xuống khay"): đưa DAC về preset chính (hoặc EQ lúc mở app) rồi mới thoát.
    try {
      const { listen } = await import('@tauri-apps/api/event');
      await listen('eleventune://quit', async () => {
        await Promise.race([presets.onQuit(), new Promise((r) => setTimeout(r, 3000))]);
        await call('app_exit').catch(() => undefined);
      });
    } catch (err) {
      console.error('[ElevenTune] Không đăng ký được sự kiện thoát:', err);
    }
    // Menu khay: danh sách preset, bấm là đổi (không mở cửa sổ).
    try {
      const { listen } = await import('@tauri-apps/api/event');
      await listen<string>('eleventune://tray-preset', async (e) => {
        await presets.whenReady();
        const p = presets.list.find((x) => x.id === e.payload);
        if (p) await presets.apply(p, { stay: true, silent: true });
      });
      $effect.root(() => {
        let timer: ReturnType<typeof setTimeout> | null = null;
        $effect(() => {
          const args = {
            labels: { open: t('tray.open'), quit: t('tray.quit'), empty: app.status === 'connected' ? t('tray.noPresets') : t('tray.noDevice') },
            presets: presets.list.map((p) => ({ id: p.id, name: p.name })),
            active: presets.currentId,
            enabled: app.status === 'connected' && presets.canApply,
          };
          if (timer) clearTimeout(timer);
          timer = setTimeout(() => void call('tray_set_menu', args).catch((err) => console.error('[ElevenTune]', err)), 150);
        });
      });
    } catch (err) {
      console.error('[ElevenTune] Không dựng được menu khay:', err);
    }
    try {
      await call('set_close_to_tray', { enabled: this.closeToTray });
      const a = await call<{ enabled: boolean; hidden: boolean }>('autostart_get');
      this.autostart = a.enabled;
      this.autostartHidden = a.hidden;
    } catch (err) {
      app.reportError(err);
    }
  }

  async setAutostart(on: boolean, hidden = this.autostartHidden) {
    try {
      await call('autostart_set', { enabled: on, hidden });
      this.autostart = on;
      this.autostartHidden = hidden;
    } catch (err) {
      app.reportError(err);
    }
  }

  async setCloseToTray(on: boolean) {
    this.closeToTray = on;
    try {
      localStorage.setItem(KEY_TRAY, on ? '1' : '0');
    } catch {
      /* bỏ qua */
    }
    try {
      await call('set_close_to_tray', { enabled: on });
    } catch (err) {
      app.reportError(err);
    }
  }
}

export const desktop = new DesktopState();
void desktop.init();
