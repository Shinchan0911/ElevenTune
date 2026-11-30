/**
 * Interface DspDriver: UI chỉ nói chuyện với driver qua đây và qua `capabilities`.
 * UI KHÔNG biết byte lệnh.
 */

/**
 * Trạng thái một tính năng:
 * - 'known'  : đã biết lệnh (devicePEQ / ja11-eq / đo trên thiết bị thật) — hiện cho mọi người.
 * - 'verify' : chưa xác minh — chỉ hiện trong "Chế độ thử nghiệm".
 * - 'absent' : thiết bị không có (chính app của hãng cũng không cung cấp) — không bao giờ hiện.
 */
export type FeatureStatus = 'known' | 'verify' | 'absent';

export interface Feature {
  status: FeatureStatus;
  /** Driver đã cài đặt tính năng này chưa (milestone nào). Chưa cài thì UI không hiện điều khiển. */
  implemented: boolean;
  /** Ghi chú cho người dùng, ví dụ "Thiết bị sẽ khởi động lại". */
  note?: string;
}

export type FilterType = 'PK' | 'LS' | 'HS' | 'LP' | 'HP';

export interface Range {
  min: number;
  max: number;
  step: number;
}

export interface PresetInfo {
  id: number;
  name: string;
  /** Có ghi band vào được không (JA11: chỉ USER1). */
  writable: boolean;
}

export interface Capabilities {
  deviceInfo: Feature;
  firmwareVersion: Feature;
  sampleRate: Feature;

  peq: Feature & {
    bands: number;
    freq: Range;
    gain: Range;
    q: Range;
    filterTypes: { type: FilterType; feature: Feature }[];
    /** Tần số mẫu mà DSP dùng để tính biquad (để vẽ đồ thị đúng). JA11 ≈ 192 kHz. */
    designSampleRate: number;
  };
  pregain: Feature & Range;
  presets: Feature & { list: PresetInfo[]; eqOffPresetId: number | null };
  eqToggle: Feature;
  saveToDevice: Feature & { reconnectsAfterSave: boolean };

  volume: Feature & Range;
  volumeLimit: Feature & Range;

  digitalFilter: Feature & { options: { id: number; name: string }[] };
  gainMode: Feature & { options: { id: number; name: string }[] };
  balance: Feature & Range;

  uacMode: Feature & { options: { id: number; name: string }[] };
  mic: Feature & { reconnectsAfterWrite: boolean };
  micGain: Feature & Range;
  factoryReset: Feature;
}

export interface DeviceInfo {
  name: string;
  vendorId: number;
  productId: number;
  /** Họ firmware nhận diện được. */
  firmwareFamily: FirmwareFamily;
  firmwareVersion: string | null;
  /** Tần số mẫu đang phát, dạng chữ ("48 kHz"), null nếu không đọc được. */
  sampleRate: string | null;
  /** Serial nếu có (WebHID không cung cấp; Tauri/hidapi có thể có). */
  serial: string | null;
  driverName: string;
  isMock: boolean;
}

/** 'ktmicro-stock' chỉ dùng để giải thích "Chưa hỗ trợ" — không có driver. */
export type FirmwareFamily = 'fiio-ja11' | 'ktmicro-stock' | 'mock' | 'unknown';

export interface Band {
  type: FilterType;
  freq: number;
  gain: number;
  q: number;
  enabled: boolean;
}

export interface EqState {
  /** Preset đang chạy; null nếu không xác định. */
  presetId: number | null;
  eqEnabled: boolean;
  /** Pregain thực (đã quy đổi, ví dụ JA11 đã trừ 12 dB headroom của firmware). */
  pregain: number;
  bands: Band[];
}

export interface DspDriver {
  readonly id: string;
  readonly displayName: string;
  readonly capabilities: Capabilities;

  connect(): Promise<void>;
  disconnect(): Promise<void>;
  readonly connected: boolean;
  /** Khoá ghi (chế độ chỉ đọc). Khi khoá, mọi lệnh ghi bị chặn trong driver. */
  readonly writeLocked: boolean;
  setWriteLocked(locked: boolean): void;
  /** Thiết bị bị rút ra / rời USB. */
  onDisconnect(listener: () => void): () => void;

  getDeviceInfo(): Promise<DeviceInfo>;

  // ---- EQ (M3). Gọi chỉ khi capabilities.peq.implemented ----
  /** Hệ số tần số PEQ (Cài đặt → Nâng cao). Tần số trong EqState luôn là tần số THỰC. */
  setFreqFactor(factor: number): void;
  /** Đọc preset đang chạy, pregain và các band của bank đang chạy. */
  readEq?(): Promise<EqState>;
  /** Áp dụng 1 band vào RAM của slot ghi được (nghe ngay, KHÔNG ghi flash). */
  applyBand?(index: number, band: Band): Promise<void>;
  /** Áp dụng pregain THỰC vào RAM (KHÔNG ghi flash). */
  applyPregain?(db: number): Promise<void>;
  selectPreset?(id: number): Promise<void>;
  setEqEnabled?(enabled: boolean): Promise<void>;
  /** Ghi toàn bộ pregain + band vào RAM của slot ghi được (ví dụ "Sao chép sang USER1"). KHÔNG ghi flash. */
  writeEq?(state: EqState): Promise<void>;
  /**
   * Ghi flash. Chỉ gọi khi người dùng bấm "Lưu vào DAC".
   * Trả về vé để kiểm tra lại (thiết bị có thể rời USB rồi quay lại — khi đó gọi verifySaved trên driver MỚI).
   */
  saveToDevice?(state: EqState): Promise<SaveTicket>;
  /** Đọc lại và so với lúc lưu. Trả danh sách khác biệt; rỗng = khớp. */
  verifySaved?(ticket: SaveTicket): Promise<string[]>;

  // ---- Cài đặt thiết bị (M6). Gọi chỉ khi capability tương ứng implemented ----
  /** Đọc các cài đặt có trên thiết bị (null = không đọc được / không có). */
  readSettings?(): Promise<DeviceSettingsState>;
  /** Âm lượng phần cứng (bậc nguyên, kẹp theo capabilities). */
  setVolume?(value: number): Promise<void>;
  /** Bật/tắt mic. Thiết bị có thể khởi động lại (xem capabilities.mic.reconnectsAfterWrite). */
  setMic?(on: boolean): Promise<void>;
  /** Chế độ UAC (id theo capabilities.uacMode.options). Thiết bị sẽ khởi động lại. */
  setUacMode?(mode: number): Promise<void>;
}

export interface DeviceSettingsState {
  volume: number | null;
  mic: boolean | null;
  uacMode: number | null;
}

export interface SaveTicket {
  /** Thiết bị sẽ rời USB rồi tự quay lại sau khi lưu. */
  reconnects: boolean;
  /** Dữ liệu riêng của driver để so sánh (app không đọc). */
  readonly data: unknown;
}

export function featureVisible(f: Feature, experimental: boolean): boolean {
  if (!f.implemented || f.status === 'absent') return false;
  return f.status === 'known' || experimental;
}

export const NOT_YET: Feature = { status: 'verify', implemented: false };
/** Thiết bị không có tính năng này. */
export const ABSENT: Feature = { status: 'absent', implemented: false };
