import { JA11_CAPABILITIES, JA11_EQ_OFF_SLOT, JA11_USER_SLOT } from '../fiioJa11/FiioJa11Driver';
import type { Band, Capabilities, DeviceInfo, DeviceSettingsState, DspDriver, EqState, SaveTicket } from '../types';

/**
 * Thiết bị mô phỏng để phát triển UI khi không cắm dongle. Mô phỏng hành vi JA11:
 * bank preset 0–3 (chỉ USER1 ghi được), slot 4 = EQ tắt, ghi RAM nghe ngay, SAVE lưu flash.
 * Mô phỏng ở mức "giá trị thực" (không mã hoá byte) — byte lệnh được test riêng với FiioJa11Driver.
 */

const pk = (freq: number, gain: number, q = 0.7): Band => ({ type: 'PK', freq, gain, q, enabled: true });

/** Vocal: số đọc từ JA11 thật (Contour, run 08). Classic/Bass: giá trị GIẢ cho mô phỏng. */
const STOCK: Record<number, Band[]> = {
  0: [pk(40, -1.9), pk(180, -4.9), pk(600, 5), pk(2200, 6), pk(7000, -2.9)],
  1: [pk(60, 2), pk(250, 1), pk(1000, 0), pk(4000, 1.5), pk(12000, 2)],
  2: [{ type: 'LS', freq: 100, gain: 6, q: 0.7, enabled: true }, pk(250, 2), pk(1000, 0), pk(4000, 0), pk(10000, 0)],
};

const FLAT: Band[] = [pk(1000, 0), pk(2000, 0), pk(5000, 0), pk(8000, 0), pk(10000, 0)];

function mockCaps(): Capabilities {
  const c: Capabilities = structuredClone(JA11_CAPABILITIES);
  c.volume.implemented = true;
  return c;
}

export interface MockOptions {
  /** Độ trễ giả lập mỗi lệnh (ms). */
  latencyMs?: number;
  /** Tỉ lệ lỗi ngẫu nhiên 0..1 để thử xử lý lỗi. */
  failRate?: number;
  /** Phiên bản firmware giả lập (mặc định "2.20" — đã kiểm thử). Dùng để thử luồng firmware lạ. */
  firmwareVersion?: string | null;
  /** Giả lập lưu flash bị lệch (để thử báo lỗi verify). */
  corruptSave?: boolean;
}

interface Bank {
  pregain: number;
  bands: Band[];
}

export class MockDriver implements DspDriver {
  readonly id = 'mock';
  readonly displayName = 'Mô phỏng (firmware JA11)';
  readonly capabilities = mockCaps();
  private _connected = false;
  private _writeLocked = true;
  private disconnectListeners = new Set<() => void>();
  private slot = JA11_EQ_OFF_SLOT;
  private lastPreset = JA11_USER_SLOT;
  private banks: Record<number, Bank> = {
    0: { pregain: 0, bands: structuredClone(STOCK[0]) },
    1: { pregain: 0, bands: structuredClone(STOCK[1]) },
    2: { pregain: 0, bands: structuredClone(STOCK[2]) },
    3: { pregain: -12, bands: structuredClone(FLAT) },
    4: { pregain: -12, bands: structuredClone(FLAT) },
  };
  private settings: DeviceSettingsState = { volume: 40, mic: true, uacMode: 1 };
  private flash: { slot: number; user: Bank } = { slot: JA11_EQ_OFF_SLOT, user: { pregain: -12, bands: structuredClone(FLAT) } };

  constructor(private readonly opts: MockOptions = {}) {}

  get connected() {
    return this._connected;
  }

  get writeLocked() {
    return this._writeLocked;
  }

  setWriteLocked(locked: boolean) {
    this._writeLocked = locked;
  }

  setFreqFactor() {
    // Mô phỏng lưu tần số thực, không cần quy đổi.
  }

  private assertWritable() {
    if (this._writeLocked) throw new Error('Đang ở chế độ chỉ đọc.');
  }

  private async delay() {
    await new Promise((r) => setTimeout(r, this.opts.latencyMs ?? 40));
    if (!this._connected) throw new Error('Thiết bị mô phỏng chưa kết nối.');
    if (this.opts.failRate && Math.random() < this.opts.failRate) throw new Error('Lỗi HID giả lập.');
  }

  async connect() {
    await new Promise((r) => setTimeout(r, this.opts.latencyMs ?? 40));
    this._connected = true;
  }

  async disconnect() {
    this._connected = false;
  }

  onDisconnect(listener: () => void) {
    this.disconnectListeners.add(listener);
    return () => this.disconnectListeners.delete(listener);
  }

  /** Dùng trong test/dev: giả lập rút thiết bị. */
  simulateUnplug() {
    this._connected = false;
    this.disconnectListeners.forEach((l) => l());
  }

  async getDeviceInfo(): Promise<DeviceInfo> {
    await this.delay();
    return {
      name: 'JadeAudio JA11',
      vendorId: 0x2972,
      productId: 0x0102,
      firmwareFamily: 'mock',
      firmwareVersion: this.opts.firmwareVersion === undefined ? '2.20' : this.opts.firmwareVersion,
      sampleRate: '48 kHz',
      serial: 'MOCK-0001',
      driverName: this.displayName,
      isMock: true,
    };
  }

  async readEq(): Promise<EqState> {
    await this.delay();
    const b = this.banks[this.slot];
    return {
      presetId: this.slot,
      eqEnabled: this.slot !== JA11_EQ_OFF_SLOT,
      pregain: b.pregain,
      bands: structuredClone(b.bands).map((x) => ({ ...x, enabled: true })),
    };
  }

  async selectPreset(id: number) {
    this.assertWritable();
    await this.delay();
    if (!(id in this.banks)) throw new Error(`Preset ${id} không hợp lệ.`);
    this.slot = id;
    if (id !== JA11_EQ_OFF_SLOT) this.lastPreset = id;
  }

  async setEqEnabled(enabled: boolean) {
    await this.selectPreset(enabled ? this.lastPreset : JA11_EQ_OFF_SLOT);
  }

  private async ensureUser() {
    if (this.slot !== JA11_USER_SLOT) await this.selectPreset(JA11_USER_SLOT);
  }

  async applyBand(index: number, band: Band) {
    this.assertWritable();
    await this.ensureUser();
    await this.delay();
    this.banks[JA11_USER_SLOT].bands[index] = { ...structuredClone(band), gain: band.enabled ? band.gain : 0 };
  }

  async applyPregain(db: number) {
    this.assertWritable();
    await this.ensureUser();
    await this.delay();
    this.banks[JA11_USER_SLOT].pregain = db;
  }

  async writeEq(state: EqState) {
    this.assertWritable();
    await this.ensureUser();
    await this.delay();
    this.banks[JA11_USER_SLOT] = {
      pregain: state.pregain,
      bands: state.bands.map((b) => ({ ...structuredClone(b), gain: b.enabled ? b.gain : 0 })),
    };
  }

  async saveToDevice(state: EqState): Promise<SaveTicket> {
    this.assertWritable();
    if (!state.eqEnabled) {
      await this.selectPreset(JA11_EQ_OFF_SLOT);
      this.flash.slot = JA11_EQ_OFF_SLOT;
      return { reconnects: false, data: { slot: JA11_EQ_OFF_SLOT } };
    }
    if (state.presetId !== JA11_USER_SLOT) throw new Error('Chỉ lưu được USER1.');
    await this.writeEq(state);
    this.flash = { slot: JA11_USER_SLOT, user: structuredClone(this.banks[JA11_USER_SLOT]) };
    if (this.opts.corruptSave) this.flash.user.bands[0].gain += 1;
    return { reconnects: false, data: { slot: JA11_USER_SLOT, user: structuredClone(this.banks[JA11_USER_SLOT]) } };
  }

  async readSettings(): Promise<DeviceSettingsState> {
    await this.delay();
    return { ...this.settings };
  }

  async setVolume(value: number) {
    this.assertWritable();
    await this.delay();
    this.settings.volume = Math.round(Math.min(60, Math.max(0, value)));
  }

  async setMic(on: boolean) {
    this.assertWritable();
    await this.delay();
    this.settings.mic = on;
  }

  async setUacMode(mode: number) {
    this.assertWritable();
    await this.delay();
    this.settings.uacMode = mode;
  }

  async verifySaved(ticket: SaveTicket): Promise<string[]> {
    await this.delay();
    const exp = ticket.data as { slot: number; user?: Bank };
    const out: string[] = [];
    if (this.flash.slot !== exp.slot) out.push(`Preset khởi động: mong đợi ${exp.slot}, đọc được ${this.flash.slot}`);
    if (exp.user) {
      if (Math.abs(exp.user.pregain - this.flash.user.pregain) > 0.05) out.push('Pregain lệch');
      exp.user.bands.forEach((b, i) => {
        const f = this.flash.user.bands[i];
        if (Math.abs(b.gain - f.gain) > 0.05 || b.freq !== f.freq || Math.abs(b.q - f.q) > 0.005 || b.type !== f.type) {
          out.push(`Band ${i + 1} lệch`);
        }
      });
    }
    return out;
  }
}
