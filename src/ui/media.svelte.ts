/**
 * Ô "Đang phát" (chỉ bản desktop): bài đang phát trên máy qua Windows Media Session
 * và mức âm thanh đầu ra qua WASAPI. Chỉ hỏi khi có ô đang hiển thị và cửa sổ không bị ẩn.
 */
import { isTauri } from '../transport/TauriHidTransport';

export interface MediaInfo {
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  app: string;
  canPrev: boolean;
  canNext: boolean;
  thumb: string | null;
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(cmd, args);
}

const INFO_MS = 1500;
const LEVEL_MS = 1000 / 30;

class MediaState {
  available = $state(isTauri());
  /** Chế độ demo (bản dev, chụp ảnh README): dữ liệu giả, không gọi Rust. */
  private demoMode = false;
  info = $state.raw<MediaInfo | null>(null);
  /** Mức đỉnh [trái, phải], 0..1, đã làm mượt (rơi chậm). */
  level = $state.raw<[number, number]>([0, 0]);
  private users = 0;
  private infoTimer: ReturnType<typeof setTimeout> | null = null;
  private raf = 0;
  private lastLevelAt = 0;
  private trackKey = '';
  private thumb: string | null = null;
  private thumbTries = 0;
  private busy = false;

  /** Gọi khi một ô "Đang phát" xuất hiện; trả hàm huỷ. */
  use(): () => void {
    if (!this.available || this.demoMode) return () => undefined;
    if (this.users++ === 0) {
      document.addEventListener('visibilitychange', this.onVis);
      this.start();
    }
    return () => {
      if (--this.users === 0) {
        document.removeEventListener('visibilitychange', this.onVis);
        this.stop();
      }
    };
  }

  private onVis = () => (document.hidden ? this.stop() : this.start());

  private start() {
    if (document.hidden) return;
    this.stop();
    void this.pollInfo();
    const tick = (now: number) => {
      this.raf = requestAnimationFrame(tick);
      if (now - this.lastLevelAt < LEVEL_MS) return;
      this.lastLevelAt = now;
      if (!this.info?.playing) {
        if (this.level[0] > 0 || this.level[1] > 0) this.level = [this.decay(this.level[0], 0), this.decay(this.level[1], 0)];
        return;
      }
      void call<[number, number]>('media_level')
        .then(([l, r]) => (this.level = [this.decay(this.level[0], l), this.decay(this.level[1], r)]))
        .catch(() => undefined);
    };
    this.raf = requestAnimationFrame(tick);
  }

  private stop() {
    if (this.infoTimer) clearTimeout(this.infoTimer);
    this.infoTimer = null;
    cancelAnimationFrame(this.raf);
    this.level = [0, 0];
  }

  /** Lên nhanh, xuống chậm (giống đồng hồ VU). */
  private decay(prev: number, next: number): number {
    return next >= prev ? next : Math.max(next, prev - 0.04);
  }

  private async pollInfo() {
    if (this.busy) return;
    this.busy = true;
    try {
      const peek = await call<MediaInfo | null>('media_get', { withThumb: false });
      if (!peek) {
        this.info = null;
        this.trackKey = '';
      } else {
        const key = `${peek.app}|${peek.title}|${peek.artist}|${peek.album}`;
        if (key !== this.trackKey) {
          this.trackKey = key;
          this.thumb = null;
          this.thumbTries = 0;
        }
        // Ảnh bìa: lấy khi đổi bài; có app (Apple Music…) gửi ảnh muộn hơn tên bài → thử lại vài lần.
        if (!this.thumb && this.thumbTries < 6) {
          this.thumbTries++;
          const full = await call<MediaInfo | null>('media_get', { withThumb: true });
          this.thumb = full?.thumb ?? null;
        }
        this.info = { ...peek, thumb: this.thumb };
      }
    } catch {
      this.info = null;
    } finally {
      this.busy = false;
      if (this.users > 0 && !document.hidden) this.infoTimer = setTimeout(() => void this.pollInfo(), INFO_MS);
    }
  }

  /** Chỉ bản dev: hiện ô "Đang phát" với dữ liệu mẫu. */
  setDemo(info: MediaInfo, level: [number, number]) {
    this.demoMode = true;
    this.available = true;
    this.info = info;
    this.level = level;
  }

  /** Tạm dừng mọi trình phát trên máy (nhớ lại để phát tiếp bằng `resume`). */
  async pauseAll(): Promise<void> {
    if (!this.available) return;
    try {
      await call('media_pause_all');
    } catch (err) {
      console.error('[ElevenTune]', err);
    }
  }

  async resume(): Promise<void> {
    if (!this.available) return;
    try {
      await call('media_resume');
    } catch (err) {
      console.error('[ElevenTune]', err);
    }
  }

  async control(action: 'toggle' | 'next' | 'prev') {
    try {
      await call('media_control', { action });
    } catch (err) {
      console.error('[ElevenTune]', err);
    }
    setTimeout(() => void this.pollInfo(), 250);
  }
}

export const media = new MediaState();
