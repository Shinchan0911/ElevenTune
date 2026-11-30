import { HidError, type HidTransport } from '../../transport/HidTransport';
import {
  ABSENT,
  type Band,
  type Capabilities,
  type DeviceInfo,
  type DeviceSettingsState,
  type DspDriver,
  type EqState,
  type SaveTicket,
} from '../types';
import {
  bandPayload,
  decodeBand,
  decodePregain,
  diffRegisters,
  encodeBand,
  encodePregain,
  parseBandData,
  pregainPayload,
  type EqRegisters,
} from './eqCodec';
import { buildGet, buildSet, CMD, decodeFirmware, decodeSampleRate, FIIO_REPORT_ID, parseReply, readInt16BE, type Reply } from './frame';

/**
 * Driver FiiO/JadeAudio JA11 (KT02H20 chạy firmware JA11 V2.2).
 * M1: kết nối, đọc phiên bản firmware và tần số mẫu.
 * M3: EQ — đọc/ghi 5 band, pregain, preset, bật/tắt EQ, lưu flash có kiểm tra lại.
 * M6: cài đặt thiết bị.
 * Byte lệnh: xem docs/PROTOCOL_FIIO.md.
 */

/** FiiO Control dùng deviceCommandInterval = 200 ms cho JA11 (Contour). Dùng cho lệnh không realtime. */
const COMMAND_GAP_MS = 200;
/**
 * Giãn cách cho lệnh ghi band/pregain lúc chỉnh realtime (kéo đồ thị). ja11-config ghi band cách 25 ms,
 * devicePEQ gửi liền nhau — đều chạy trên JA11. Giá trị an toàn tối ưu cần đo trên thiết bị.
 */
export const REALTIME_GAP_MS = 30;
const REPLY_TIMEOUT_MS = 1000;
/** Chờ sau khi đặt số band / trước lệnh save (devicePEQ dùng 100 ms). */
const SETTLE_MS = 100;
/** Slot ghi được duy nhất trên JA11 (USER1) và slot "EQ tắt". */
export const JA11_USER_SLOT = 3;
export const JA11_EQ_OFF_SLOT = 4;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const JA11_CAPABILITIES: Capabilities = {
  deviceInfo: { status: 'known', implemented: true },
  firmwareVersion: { status: 'known', implemented: true },
  sampleRate: { status: 'known', implemented: true },
  peq: {
    status: 'known',
    implemented: true,
    bands: 5,
    freq: { min: 20, max: 20000, step: 1 },
    gain: { min: -12, max: 12, step: 0.1 },
    q: { min: 0.1, max: 10, step: 0.01 },
    filterTypes: [
      { type: 'PK', feature: { status: 'known', implemented: true } },
      { type: 'LS', feature: { status: 'known', implemented: true } },
      { type: 'HS', feature: { status: 'known', implemented: true } },
      // Contour đo trên JA11: LP(4)/HP(5) chạy đúng, nhưng FiiO Control không có → thử nghiệm.
      { type: 'LP', feature: { status: 'verify', implemented: true } },
      { type: 'HP', feature: { status: 'verify', implemented: true } },
    ],
    designSampleRate: 192000,
  },
  // Pregain THỰC: thanh ghi = thực + 12 dB (firmware tự trừ 12 dB headroom cho USER1).
  pregain: { status: 'known', implemented: true, min: -24, max: 0, step: 0.1 },
  presets: {
    status: 'known',
    implemented: true,
    list: [
      { id: 0, name: 'Vocal', writable: false },
      { id: 1, name: 'Classic', writable: false },
      { id: 2, name: 'Bass', writable: false },
      { id: 3, name: 'USER1', writable: true },
    ],
    eqOffPresetId: 4,
  },
  eqToggle: { status: 'known', implemented: true },
  saveToDevice: { status: 'known', implemented: true, reconnectsAfterSave: true },
  volume: { status: 'known', implemented: true, min: 0, max: 60, step: 1, note: '~1 dB mỗi bậc (Contour đo trên JA11)' },
  // FiiO Control 4.6.2 chỉ có âm lượng, mic, UAC cho JA11 (PROTOCOL_FIIO §3.3). Các mục dưới: thiết bị không có.
  volumeLimit: { ...ABSENT, min: 0, max: 60, step: 1 },
  digitalFilter: { ...ABSENT, options: [] },
  gainMode: { ...ABSENT, options: [] },
  balance: { ...ABSENT, min: -12, max: 12, step: 1 },
  // Đã thấy trên dongle thật (2026-11-30): 2.0 → 1.0 (PID đổi 0102 → 0101) và 1.0 → 2.0 đều có tác dụng.
  uacMode: {
    status: 'known',
    implemented: true,
    options: [
      { id: 0, name: 'UAC 1.0' },
      { id: 1, name: 'UAC 2.0' },
    ],
    note: 'Đổi chế độ làm thiết bị khởi động lại; ở UAC 1.0 thiết bị hiện là 2972:0101.',
  },
  mic: { status: 'known', implemented: true, reconnectsAfterWrite: true, note: 'Mỗi lần đổi, thiết bị kết nối lại (~2,4 s).' },
  micGain: { ...ABSENT, min: 0, max: 0, step: 1 },
  factoryReset: { ...ABSENT },
};

export class FiioJa11Driver implements DspDriver {
  readonly id = 'fiio-ja11';
  readonly displayName = 'Firmware JA11';
  readonly capabilities = JA11_CAPABILITIES;

  /** Hàng đợi: mỗi lần chỉ 1 lệnh đang chờ trả lời. */
  private queue: Promise<unknown> = Promise.resolve();
  private lastCommandAt = 0;
  /**
   * Khoá ghi: mặc định BẬT. App chỉ mở khoá khi firmware nằm trong danh sách đã kiểm thử
   * (versions.ts) hoặc người dùng xác nhận tiếp tục với phiên bản lạ.
   */
  private _writeLocked = true;
  private freqFactor = 1;
  /** Slot đang chạy theo lần đọc / ghi gần nhất (null = chưa biết). */
  private slot: number | null = null;
  /** Preset để bật lại khi người dùng bật EQ. */
  private lastPreset = JA11_USER_SLOT;

  constructor(private readonly transport: HidTransport) {}

  get connected(): boolean {
    return this.transport.isOpen;
  }

  async connect(): Promise<void> {
    await this.transport.open();
    // KHÔNG gửi bất kỳ lệnh ghi nào khi kết nối (đặc biệt không đụng âm lượng).
  }

  async disconnect(): Promise<void> {
    await this.queue.catch(() => undefined);
    await this.transport.close();
  }

  get writeLocked(): boolean {
    return this._writeLocked;
  }

  setWriteLocked(locked: boolean): void {
    this._writeLocked = locked;
  }

  onDisconnect(listener: () => void): () => void {
    return this.transport.onDisconnect(listener);
  }

  async getDeviceInfo(): Promise<DeviceInfo> {
    const d = this.transport.descriptor;
    const fw = await this.get(CMD.FIRMWARE).then(
      (r) => decodeFirmware(r.data),
      (err) => {
        console.warn('[ElevenTune] Không đọc được phiên bản firmware:', err);
        return null;
      },
    );
    const rate = await this.get(CMD.SAMPLE_RATE).then(
      (r) => decodeSampleRate(r.data),
      (err) => {
        console.warn('[ElevenTune] Không đọc được tần số mẫu:', err);
        return null;
      },
    );
    if (fw === null && rate === null) {
      throw new HidError(
        'protocol',
        'Thiết bị không trả lời lệnh FiiO. Có thể firmware không phải JA11, hoặc thiết bị đang bị app khác giữ.',
      );
    }
    return {
      name: d.productName || 'JadeAudio JA11',
      vendorId: d.vendorId,
      productId: d.productId,
      firmwareFamily: 'fiio-ja11',
      firmwareVersion: fw,
      sampleRate: rate,
      serial: d.serial ?? null,
      driverName: this.displayName,
      isMock: false,
    };
  }

  // ---------------------------------------------------------------- EQ (M3)

  setFreqFactor(factor: number): void {
    this.freqFactor = factor > 0 && Number.isFinite(factor) ? factor : 1;
  }

  private async readU8(cmd: number): Promise<number> {
    const r = await this.get(cmd);
    if (r.data.length < 1) throw new HidError('protocol', `Trả lời lệnh 0x${cmd.toString(16)} thiếu dữ liệu.`);
    return r.data[0];
  }

  /** Đọc thanh ghi EQ của bank đang chạy. Đọc slot ở đầu và cuối; khác nhau thì đọc lại 1 lần (Contour). */
  private async readRegisters(attempt = 0): Promise<EqRegisters> {
    const slotA = await this.readU8(CMD.PRESET);
    const count = await this.readU8(CMD.BAND_COUNT);
    const pre = await this.get(CMD.PREGAIN);
    if (pre.data.length < 2) throw new HidError('protocol', 'Trả lời pregain thiếu dữ liệu.');
    const n = Math.min(count, this.capabilities.peq.bands);
    const bands = [];
    for (let i = 0; i < n; i++) {
      const r = await this.get(CMD.BAND, [i]);
      const parsed = parseBandData(r.data);
      if (!parsed || parsed.index !== i) throw new HidError('protocol', `Trả lời band ${i + 1} sai định dạng hoặc sai chỉ số.`);
      bands.push(parsed.regs);
    }
    const slotB = await this.readU8(CMD.PRESET);
    if (slotA !== slotB) {
      if (attempt === 0) return this.readRegisters(1);
      throw new HidError('protocol', `Preset thay đổi trong lúc đọc (${slotA} → ${slotB}). Hãy thử đọc lại.`);
    }
    this.slot = slotB;
    if (slotB !== JA11_EQ_OFF_SLOT) this.lastPreset = slotB;
    return { slot: slotB, pregainTenths: readInt16BE(pre.data[0], pre.data[1]), bands };
  }

  async readEq(): Promise<EqState> {
    const regs = await this.readRegisters();
    return {
      presetId: regs.slot,
      eqEnabled: regs.slot !== JA11_EQ_OFF_SLOT,
      pregain: decodePregain(regs.pregainTenths),
      bands: regs.bands.map((b) => decodeBand(b, this.freqFactor)),
    };
  }

  private validSlot(id: number): boolean {
    return id === JA11_EQ_OFF_SLOT || this.capabilities.presets.list.some((p) => p.id === id);
  }

  async selectPreset(id: number): Promise<void> {
    if (!this.validSlot(id)) throw new HidError('blocked', `Preset ${id} không hợp lệ trên JA11.`);
    await this.set(CMD.PRESET, [id]);
    const now = await this.readU8(CMD.PRESET);
    if (now !== id) throw new HidError('protocol', `Đã chọn preset ${id} nhưng thiết bị báo đang ở ${now}.`);
    this.slot = id;
    if (id !== JA11_EQ_OFF_SLOT) this.lastPreset = id;
  }

  async setEqEnabled(enabled: boolean): Promise<void> {
    await this.selectPreset(enabled ? this.lastPreset : JA11_EQ_OFF_SLOT);
  }

  /** Ghi band/pregain chỉ vào USER1. Nếu đang ở preset khác thì chọn USER1 trước (nghe sẽ đổi). */
  private async ensureUserSlot(): Promise<void> {
    if (this.slot === JA11_USER_SLOT) return;
    await this.selectPreset(JA11_USER_SLOT);
  }

  async applyBand(index: number, band: Band): Promise<void> {
    if (!Number.isInteger(index) || index < 0 || index >= this.capabilities.peq.bands) {
      throw new HidError('blocked', `Band ${index + 1} không tồn tại.`);
    }
    await this.ensureUserSlot();
    const regs = encodeBand(band, this.freqFactor, this.capabilities.peq);
    await this.set(CMD.BAND, bandPayload(index, regs), REALTIME_GAP_MS);
  }

  async applyPregain(db: number): Promise<void> {
    await this.ensureUserSlot();
    await this.set(CMD.PREGAIN, pregainPayload(encodePregain(db, this.capabilities.pregain)), REALTIME_GAP_MS);
  }

  private expectedRegisters(state: EqState): EqRegisters {
    return {
      slot: JA11_USER_SLOT,
      pregainTenths: encodePregain(state.pregain, this.capabilities.pregain),
      bands: state.bands.slice(0, this.capabilities.peq.bands).map((b) => encodeBand(b, this.freqFactor, this.capabilities.peq)),
    };
  }

  async writeEq(state: EqState): Promise<void> {
    if (state.bands.length !== this.capabilities.peq.bands) {
      throw new HidError('blocked', `Cần đúng ${this.capabilities.peq.bands} band, nhận ${state.bands.length}.`);
    }
    const exp = this.expectedRegisters(state);
    await this.ensureUserSlot();
    await this.set(CMD.PREGAIN, pregainPayload(exp.pregainTenths));
    await this.set(CMD.BAND_COUNT, [this.capabilities.peq.bands]);
    await sleep(SETTLE_MS);
    for (let i = 0; i < exp.bands.length; i++) await this.set(CMD.BAND, bandPayload(i, exp.bands[i]));
  }

  /**
   * Lưu flash (chỉ khi người dùng bấm "Lưu vào DAC").
   * - EQ bật: ghi pregain + 5 band vào USER1 rồi SAVE slot 3 → khởi động với USER1.
   * - EQ tắt: chọn slot 4 rồi SAVE slot 4 → khởi động với EQ tắt (ja11-eq).
   * Lệnh SAVE được AWAIT trước khi trả về (lỗi devicePEQ gốc, ja11-eq sửa). Sau đó JA11 rời USB ~2,3 s.
   */
  async saveToDevice(state: EqState): Promise<SaveTicket> {
    if (!state.eqEnabled) {
      if (this.slot !== JA11_EQ_OFF_SLOT) await this.selectPreset(JA11_EQ_OFF_SLOT);
      await sleep(SETTLE_MS);
      await this.set(CMD.SAVE, [JA11_EQ_OFF_SLOT]);
      const data: EqRegisters = { slot: JA11_EQ_OFF_SLOT, pregainTenths: 0, bands: [] };
      return { reconnects: true, data };
    }
    if (state.presetId !== JA11_USER_SLOT) {
      throw new HidError('blocked', 'Chỉ lưu được USER1. Hãy sao chép preset sang USER1 trước.');
    }
    const expected = this.expectedRegisters(state);
    await this.writeEq(state);
    await sleep(SETTLE_MS);
    await this.set(CMD.SAVE, [JA11_USER_SLOT]);
    return { reconnects: true, data: expected };
  }

  async verifySaved(ticket: SaveTicket): Promise<string[]> {
    const expected = ticket.data as EqRegisters;
    const actual = await this.readRegisters();
    if (expected.slot === JA11_EQ_OFF_SLOT) {
      return actual.slot === JA11_EQ_OFF_SLOT ? [] : [`Preset khởi động: mong đợi EQ tắt (4), đọc được ${actual.slot}`];
    }
    return diffRegisters(expected, actual);
  }


  // ---------------------------------------------------------------- Cài đặt thiết bị (M6)

  /** Đọc 1 byte; lỗi/timeout → null (thiết bị có thể không trả lời lệnh đó). */
  private async tryReadU8(cmd: number): Promise<number | null> {
    try {
      return await this.readU8(cmd);
    } catch (err) {
      console.warn(`[ElevenTune] Không đọc được 0x${cmd.toString(16)}:`, err);
      return null;
    }
  }

  async readSettings(): Promise<DeviceSettingsState> {
    const volume = await this.tryReadU8(CMD.VOLUME);
    const mic = await this.tryReadU8(CMD.MIC);
    const uac = await this.tryReadU8(CMD.UAC);
    const v = this.capabilities.volume;
    return {
      volume: volume !== null && volume >= v.min && volume <= v.max ? volume : null,
      mic: mic === 0 || mic === 1 ? mic === 1 : null,
      uacMode: uac !== null && this.capabilities.uacMode.options.some((o) => o.id === uac) ? uac : null,
    };
  }

  /** Âm lượng phần cứng 0–60 (Contour: ~1,02 dB/bậc, không rời USB). Kẹp trước khi gửi. */
  async setVolume(value: number): Promise<void> {
    const v = this.capabilities.volume;
    if (!Number.isFinite(value)) throw new HidError('blocked', 'Âm lượng không hợp lệ.');
    const level = Math.round(Math.min(v.max, Math.max(v.min, value)));
    await this.set(CMD.VOLUME, [level]);
  }

  /** Mic in-line (Contour: mỗi lần ghi thiết bị re-enumerate ~2,4 s). */
  async setMic(on: boolean): Promise<void> {
    await this.set(CMD.MIC, [on ? 1 : 0]);
  }

  /** Chế độ UAC 0 = 1.0, 1 = 2.0. Thiết bị khởi động lại. [gợi ý mạnh] — chưa ai test trên JA11. */
  async setUacMode(mode: number): Promise<void> {
    if (!this.capabilities.uacMode.options.some((o) => o.id === mode)) throw new HidError('blocked', `Chế độ UAC ${mode} không hợp lệ.`);
    await this.set(CMD.UAC, [mode]);
  }

  /** Gửi lệnh GET và chờ reply có cùng CMD. Tuần tự hoá qua hàng đợi. */
  protected get(cmd: number, args: number[] = []): Promise<Reply> {
    const job = this.queue.then(async () => {
      const wait = this.lastCommandAt + COMMAND_GAP_MS - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      const frame = buildGet(cmd, args);
      const pending = this.transport.receive((reportId, data) => {
        if (reportId !== FIIO_REPORT_ID) return false;
        const rep = parseReply(data);
        return rep !== null && rep.cmd === cmd;
      }, REPLY_TIMEOUT_MS);
      try {
        await this.transport.sendReport(FIIO_REPORT_ID, frame);
      } catch (err) {
        pending.catch(() => undefined);
        throw err;
      } finally {
        this.lastCommandAt = performance.now();
      }
      const { data } = await pending;
      const rep = parseReply(data);
      if (!rep) throw new HidError('protocol', `Trả lời lệnh 0x${cmd.toString(16)} sai định dạng.`);
      return rep;
    });
    this.queue = job.catch(() => undefined);
    return job;
  }

  /**
   * Gửi lệnh SET (không chờ reply). Bị chặn khi đang khoá ghi. Dùng từ M3.
   * Allowlist lệnh nằm ở frame.ts (buildSet).
   */
  protected set(cmd: number, data: number[], gapMs = COMMAND_GAP_MS): Promise<void> {
    if (this._writeLocked) {
      return Promise.reject(
        new HidError('blocked', 'Đang ở chế độ chỉ đọc (firmware chưa kiểm thử). Hãy xác nhận ở tab Thiết bị để cho phép ghi.'),
      );
    }
    const frame = buildSet(cmd, data);
    const job = this.queue.then(async () => {
      const wait = this.lastCommandAt + gapMs - performance.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      try {
        await this.transport.sendReport(FIIO_REPORT_ID, frame);
      } finally {
        this.lastCommandAt = performance.now();
      }
    });
    this.queue = job.catch(() => undefined);
    return job;
  }
}
