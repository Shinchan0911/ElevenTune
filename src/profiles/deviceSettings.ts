/**
 * Cài đặt phần cứng DAC — MỘT bộ chung cho app, lưu localStorage của trình duyệt (bọc try/catch).
 * Không lưu theo từng thiết bị: mọi dongle firmware JA11 đều báo cùng tên và WebHID không có serial,
 * nên "lưu riêng cho thiết bị" không làm được trên web (quyết định 2026-11-30).
 *
 * - freqFactor: "Hệ số tần số PEQ" (Cài đặt → Nâng cao). Mặc định 1.0. Một số máy JA11 / dongle KT02H20
 *   áp PEQ ở tần số cao hơn giá trị đặt (~1.83–2 lần). Không bắt buộc, không chặn chỉnh EQ.
 *   Quy đổi nằm ở drivers/freqFactor.ts.
 */

export interface DeviceSettings {
  freqFactor: number;
}

export const FREQ_FACTOR_DEFAULT = 1.0;
export const FREQ_FACTOR_MIN = 0.5;
export const FREQ_FACTOR_MAX = 4.0;
export const FREQ_FACTOR_PRESETS = [1.0, 1.83, 2.0] as const;

export function defaultSettings(): DeviceSettings {
  return { freqFactor: FREQ_FACTOR_DEFAULT };
}

/** Kẹp vào 0.5–4.0, làm tròn 3 chữ số. Giá trị không hợp lệ → 1.0. */
export function clampFactor(v: number): number {
  if (!Number.isFinite(v)) return FREQ_FACTOR_DEFAULT;
  return Math.min(FREQ_FACTOR_MAX, Math.max(FREQ_FACTOR_MIN, Math.round(v * 1000) / 1000));
}

/** Kiểm tra dữ liệu đọc từ storage (có thể hỏng / do phiên bản cũ ghi). Thiếu trường → mặc định. */
export function parseSettings(raw: unknown): DeviceSettings {
  const s = defaultSettings();
  if (!raw || typeof raw !== 'object') return s;
  const r = raw as Record<string, unknown>;
  if (typeof r.freqFactor === 'number') s.freqFactor = clampFactor(r.freqFactor);
  return s;
}

const STORAGE_KEY = 'eleventune.settings';

export interface KeyValueStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

export class DeviceSettingsStore {
  constructor(private readonly store: KeyValueStore | null = safeLocalStorage()) {}

  get(): DeviceSettings {
    if (!this.store) return defaultSettings();
    try {
      const raw = this.store.getItem(STORAGE_KEY);
      return parseSettings(raw ? JSON.parse(raw) : null);
    } catch (err) {
      console.warn('[ElevenTune] Cài đặt trong storage bị hỏng, dùng mặc định:', err);
      return defaultSettings();
    }
  }

  /** Ném lỗi nếu không lưu được để UI báo cho người dùng. */
  set(settings: DeviceSettings): void {
    if (!this.store) throw new Error('Trình duyệt chặn bộ nhớ cục bộ — cài đặt chỉ giữ tới khi đóng trang.');
    this.store.setItem(STORAGE_KEY, JSON.stringify(settings));
  }
}

function safeLocalStorage(): KeyValueStore | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}
