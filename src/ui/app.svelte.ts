import { AppError as LocalizedError } from '../i18n/errors';
import { errorText } from '../i18n/index.svelte';
import { identify, pickInterface, type Identification } from '../drivers/registry';
import { checkFirmware, type FirmwareCheck } from '../drivers/fiioJa11/versions';
import type { Band, DeviceInfo, DeviceSettingsState, DspDriver, EqState, SaveTicket } from '../drivers/types';
import { clampFactor, DeviceSettingsStore, type DeviceSettings } from '../profiles/deviceSettings';
import { HidError, type HidDeviceDescriptor } from '../transport/HidTransport';
import type { CaptureDevice, LogEntry } from '../devtools/hidLog';
import type { EqSnapshot } from '../presets/model';
import { autoPregain as computeAutoPregain } from '../dsp/response';
import { LatestWins } from '../util/latestWins';
import { createBackend, type DeviceEntry } from '../transport/backend';
import type { HidTransport } from '../transport/HidTransport';

export type Tab = 'eq' | 'presets' | 'tools' | 'device' | 'settings';

export interface KnownDevice extends DeviceEntry {
  ident: Identification;
}

export interface AppError {
  id: number;
  message: string;
}

/**
 * - 'reconnecting' (desktop): JA11 khởi động lại sau SAVE → app tự dò lại và kết nối.
 * - 'needUser': không tự kết nối lại được (trình duyệt mất quyền WebHID vì JA11 không có serial,
 *   hoặc desktop không thấy thiết bị quay lại) → người dùng bấm "Kết nối lại".
 */
export type SavePhase = 'writing' | 'waiting' | 'reconnecting' | 'needUser';

export interface SaveResult {
  at: Date;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Chờ tối đa bấy lâu để thấy thiết bị rời USB sau SAVE (JA11 rời gần như ngay). Không rời thì coi như xong. */
const SAVE_LEAVE_WAIT_MS = 2500;
/** Desktop: thời gian tối đa chờ thiết bị quay lại sau SAVE (JA11 ~2,3 s). */
const SAVE_RETURN_WAIT_MS = 8000;

export interface UnsupportedDevice {
  descriptor: HidDeviceDescriptor;
  ident: Identification;
}

/** Giới hạn bản ghi HID Logger giữ trong bộ nhớ (bỏ bản cũ nhất). */
export const LOG_LIMIT = 20000;

function loadBool(key: string, def: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    return v === null ? def : v === '1';
  } catch {
    return def;
  }
}
function saveBool(key: string, v: boolean) {
  try {
    localStorage.setItem(key, v ? '1' : '0');
  } catch (err) {
    console.warn('[ElevenTune] localStorage lỗi:', err);
  }
}

let errorSeq = 0;

class AppState {
  tab = $state<Tab>('eq');
  /** Trang hướng dẫn "Thiết bị của bạn có dùng được không?" */
  showGuide = $state(false);
  /** HID Logger (chế độ nhà phát triển). */
  showLogger = $state(false);
  status = $state<'idle' | 'connecting' | 'connected'>('idle');
  driver = $state.raw<DspDriver | null>(null);
  info = $state<DeviceInfo | null>(null);
  /** Thiết bị được chọn nhưng không chạy firmware JA11 — không gửi lệnh. */
  unsupported = $state<UnsupportedDevice | null>(null);
  firmware = $state<FirmwareCheck | null>(null);
  /** Chế độ chỉ đọc (khoá ghi). Mặc định true tới khi firmware được xác nhận. */
  readOnly = $state(true);
  /** Cài đặt phần cứng DAC — một bộ chung cho app (hệ số tần số PEQ, điện áp ra). */
  deviceSettings = $state<DeviceSettings>(new DeviceSettingsStore().get());
  known = $state.raw<KnownDevice[]>([]);
  errors = $state<AppError[]>([]);
  notice = $state<'unplugged' | null>(null);
  experimental = $state(loadBool('eleventune.experimental', false));
  /** HID Logger: bản ghi trực tiếp của phiên này (giữ qua các lần kết nối lại). */
  liveLog = $state.raw<LogEntry[]>([]);
  logPaused = $state(false);
  /** File capture đã nhập (ví dụ bắt từ web FiiO). */
  importedLog = $state.raw<{ name: string; source: string; createdAt: string; device: CaptureDevice | null; entries: LogEntry[] } | null>(null);
  private logT0 = performance.now();
  /** Nguồn thiết bị: desktop (Tauri/hidapi) hoặc trình duyệt (WebHID). */
  readonly backend = createBackend();
  readonly hidAvailable = this.backend.available;
  readonly isDesktop = this.backend.kind === 'tauri';
  /** Người dùng vừa bấm "Ngắt kết nối" → không tự kết nối lại cho tới khi cắm lại dongle. */
  private userDisconnected = false;
  private seenKeys = new Set<string>();

  // ---- EQ (M3) ----
  eq = $state<EqState | null>(null);
  eqLoading = $state(false);
  /** Auto-pregain chống clip: chỉ HẠ pregain khi đỉnh EQ + pregain > 0 dB (không bao giờ tự tăng). */
  autoPregain = $state(loadBool('eleventune.autoPregain', true));
  /** Hàng đợi ghi realtime: giá trị mới nhất thắng, giãn ~30 ms. */
  private writer = new LatestWins<string>(30, (err) => this.onLiveWriteError(err));
  private lastLiveErrorAt = 0;
  /** Hook cho module preset (undo/redo, A/B) — tránh import vòng. */
  eqHooks: {
    loaded?: (presetChanged: boolean) => void;
    edited?: () => void;
    /** Vừa kết nối và đọc EQ xong. `fresh` = không phải kết nối lại sau "Lưu vào DAC". */
    connected?: (fresh: boolean) => Promise<void>;
  } = {};
  /**
   * EQ của DAC lúc app vừa kết nối (trạng thái trong flash, trước khi app tự áp dụng preset).
   * Khi thoát app → trả DAC về đúng trạng thái này (RAM). Sau "Lưu vào DAC" → là bản vừa lưu.
   */
  private startupEq: EqState | null = null;
  /** Đang gửi lệnh EQ (khoá thao tác chồng lên nhau). */
  eqBusy = $state(false);
  /** Đã áp dụng vào RAM nhưng chưa lưu flash. */
  eqDirty = $state(false);
  saving = $state<SavePhase | null>(null);
  /** Thao tác đang làm thiết bị khởi động lại (tiêu đề lớp phủ). */
  savingKind = $state<'save' | 'mic' | 'uac'>('save');
  /**
   * Dongle JA11 đã mở nhưng không trả lời lệnh nào. Đã thấy trên thiết bị thật (2026-11-30), hay gặp khi bật mic
   * và dongle tạo cổng micro (HID ở interface 3), lúc có lúc không. Cách thoát (người dùng kiểm chứng): rút dongle,
   * chờ ~5 giây cho dongle xả điện, cắm lại → app tự kết nối. App KHÔNG gửi lệnh ghi nào khi dongle không trả lời.
   */
  noReply = $state(false);
  /** Mô tả USB của thiết bị đang kết nối (để biết interface, serial). */
  connectedDescriptor = $state.raw<HidDeviceDescriptor | null>(null);
  /** Cài đặt thiết bị đọc từ DAC (M6). */
  settings = $state<DeviceSettingsState | null>(null);
  /** Đang đọc (hoặc đang thử đọc lại) cài đặt thiết bị. */
  settingsLoading = $state(false);
  /** Lần cuối người dùng đổi âm lượng (để đọc nền không ghi đè). */
  private lastVolumeChange = -Infinity;
  saveResult = $state<SaveResult | null>(null);
  /** Đang kết nối lại sau khi lưu → giữ nguyên tab hiện tại. */
  private reconnectingAfterSave = false;
  /** Đang chờ thiết bị rời USB vì SAVE — không coi là "bị rút ra". */
  private expectReconnect = false;
  private lastKnownKey: string | null = null;

  private readonly settingsStore = new DeviceSettingsStore();
  private offDisconnect: (() => void) | null = null;
  private offTraffic: (() => void) | null = null;

  setExperimental(v: boolean) {
    this.experimental = v;
    saveBool('eleventune.experimental', v);
  }

  reportError(err: unknown) {
    const message = errorText(err);
    console.error('[ElevenTune]', err);
    this.errors = [...this.errors, { id: ++errorSeq, message }];
    if (this.experimental) this.addMark(`⚠ ${message}`, true); // lỗi hiện luôn trong HID Logger
  }

  private pushLog(e: LogEntry) {
    const next = this.liveLog.length >= LOG_LIMIT ? this.liveLog.slice(-LOG_LIMIT + 1) : this.liveLog.slice();
    next.push(e);
    this.liveLog = next;
  }

  /** Thêm mốc đánh dấu vào log trực tiếp (ví dụ "Bấm UAC 2.0"). `force`: ghi cả khi đang tạm dừng. */
  addMark(label: string, force = false) {
    const l = label.trim();
    if (!l || (this.logPaused && !force)) return;
    this.pushLog({ t: performance.now() - this.logT0, dir: 'mark', label: l });
  }

  clearLiveLog() {
    this.liveLog = [];
    this.logT0 = performance.now();
  }

  /** Thiết bị hiện tại cho phần đầu file capture. */
  get captureDevice(): CaptureDevice | null {
    return this.info ? { vendorId: this.info.vendorId, productId: this.info.productId, productName: this.info.name } : null;
  }

  dismissError(id: number) {
    this.errors = this.errors.filter((e) => e.id !== id);
  }

  private toKnown(entries: DeviceEntry[]): KnownDevice[] {
    return entries.map((e) => ({ ...e, ident: identify(e.descriptor) }));
  }

  async refreshKnown() {
    try {
      this.known = this.toKnown(await this.backend.list());
    } catch (err) {
      this.reportError(err);
    }
  }

  /** Danh sách thiết bị thay đổi (cắm/rút) hoặc lúc khởi động. Desktop: tự kết nối nếu có đúng 1 dongle JA11. */
  async onDevicesChanged() {
    await this.refreshKnown();
    const keys = new Set(this.known.map((k) => k.key));
    if ([...keys].some((k) => !this.seenKeys.has(k))) this.userDisconnected = false; // vừa cắm dongle mới
    this.seenKeys = keys;
    await this.maybeAutoConnect();
  }

  private async maybeAutoConnect() {
    if (!this.isDesktop || this.status !== 'idle' || this.saving !== null || this.userDisconnected || this.unsupported) return;
    const sup = this.known.filter((k) => k.ident.supported);
    if (sup.length === 1) await this.connectKnown(sup[0]);
  }

  /** Nút "Chọn thiết bị…" (web: hộp thoại trình duyệt; desktop: dò lại). */
  async chooseDevice() {
    try {
      const picked = this.toKnown(await this.backend.request());
      await this.refreshKnown();
      if (picked.length === 0) {
        if (this.isDesktop) this.reportError(new LocalizedError('err.noDongle'));
        return; // web: người dùng huỷ hộp thoại
      }
      const target = picked.find((k) => k.ident.supported) ?? picked[0];
      this.userDisconnected = false;
      await this.connectKnown(target);
    } catch (err) {
      this.reportError(err);
    }
  }

  /** Người dùng bấm "Ngắt kết nối". */
  async userDisconnect() {
    this.userDisconnected = true;
    await this.disconnect();
  }

  async connectKnown(k: KnownDevice) {
    if (!k.ident.supported || !k.ident.create) {
      // Không chạy firmware JA11: chỉ hiện "Chưa hỗ trợ". KHÔNG mở thiết bị, KHÔNG gửi lệnh nào.
      await this.disconnect();
      this.unsupported = { descriptor: k.descriptor, ident: k.ident };
      return;
    }
    const transport = pickInterface(k.makeTransports());
    if (!transport) {
      this.reportError(new LocalizedError('err.noInterface'));
      return;
    }
    this.lastKnownKey = k.key;
    // Đang chờ kiểm tra sau khi lưu → giữ nguyên tab hiện tại (EQ).
    await this.attach(k.ident.create(transport), transport, { keepTab: this.reconnectingAfterSave });
  }

  /** Chỉ bản dev (npm run dev): thiết bị mô phỏng để thử giao diện. Bản build không có. */
  async connectMock() {
    if (!import.meta.env.DEV) return;
    const { MockDriver } = await import('../drivers/mock/MockDriver');
    await this.attach(new MockDriver({}), null);
  }

  closeUnsupported() {
    this.unsupported = null;
  }

  private async attach(
    driver: DspDriver,
    transport: HidTransport | null,
    opts: { keepTab?: boolean } = {},
  ): Promise<boolean> {
    await this.disconnect();
    this.status = 'connecting';
    this.settingsLoading = true; // giao diện hiện "Đang đọc…" tới khi đọc xong cài đặt
    this.notice = null;
    this.unsupported = null;
    try {
      if (transport) {
        const d = transport.descriptor;
        this.connectedDescriptor = d;
        this.addMark(`Kết nối: ${d.productName} (${d.vendorId.toString(16)}:${d.productId.toString(16)})`, true);
        this.offTraffic = transport.onTraffic((t) => {
          if (this.logPaused) return;
          this.pushLog({ t: t.time - this.logT0, dir: t.direction, reportId: t.reportId, data: Array.from(t.data) });
        });
      }
      driver.setWriteLocked(true);
      await driver.connect();
      this.driver = driver;
      this.offDisconnect = driver.onDisconnect(() => this.handleUnplug());
      this.status = 'connected';
      await this.refreshInfo();
      if (!this.noReply) {
        const afterSave = !!opts.keepTab && this.savingKind === 'save';
        await this.loadEq();
        this.startupEq = this.eq ? ($state.snapshot(this.eq) as EqState) : null;
        await this.loadSettings();
        await this.eqHooks.connected?.(!afterSave);
      } else {
        this.settingsLoading = false;
        this.tab = 'device'; // hiện cảnh báo "rút ra, chờ 5 giây, cắm lại"
      }
      return true;
    } catch (err) {
      this.reportError(err);
      await driver.disconnect().catch(() => undefined);
      this.cleanup();
      return false;
    }
  }

  /** Đọc thông tin thiết bị. `silent`: lỗi không hiện thông báo (đồng bộ nền). Trả true nếu đọc được. */
  async refreshInfo(opts: { silent?: boolean } = {}): Promise<boolean> {
    const driver = this.driver;
    if (!driver) return false;
    try {
      const info = await driver.getDeviceInfo();
      this.info = info;
      this.applyFirmwareCheck(checkFirmware(info.firmwareVersion));
      driver.setFreqFactor(this.deviceSettings.freqFactor);
      this.noReply = false;
      return true;
    } catch (err) {
      // JA11 không trả lời → hiện màn hình khôi phục thay vì chuỗi lỗi chung chung.
      if (driver.id === 'fiio-ja11' && err instanceof HidError && err.code === 'protocol') {
        this.noReply = true;
        return false;
      }
      if (!opts.silent) this.reportError(err);
      return false;
    }
  }

  /** Cổng HID của dongle đang ở interface khác 2 (dấu hiệu đang có cổng micro). */
  get micInterfaceActive(): boolean {
    const n = this.connectedDescriptor?.interfaceNumber;
    return n !== undefined && n !== 2;
  }

  private applyFirmwareCheck(check: FirmwareCheck) {
    // Chỉ thay đổi kết quả kiểm tra khi phiên bản đổi — không tự mở khoá lại sau khi người dùng đã khoá.
    const prev = this.firmware;
    const same =
      prev !== null &&
      prev.kind === check.kind &&
      (check.kind !== 'untested' || (prev.kind === 'untested' && prev.version === check.version));
    this.firmware = check;
    if (!same) this.setReadOnly(check.kind !== 'tested');
  }

  /** Người dùng xác nhận tiếp tục với firmware chưa kiểm thử → cho phép ghi. */
  confirmUntestedFirmware() {
    this.setReadOnly(false);
  }

  setReadOnly(v: boolean) {
    this.readOnly = v;
    this.driver?.setWriteLocked(v);
  }

  /** Đổi "Hệ số tần số PEQ" (Cài đặt → Nâng cao), lưu theo thiết bị. */
  setFreqFactor(v: number) {
    this.updateDeviceSettings({ ...this.deviceSettings, freqFactor: clampFactor(v) });
    this.driver?.setFreqFactor(this.deviceSettings.freqFactor);
    // Tần số hiển thị đổi theo hệ số → đọc lại (chỉ đọc, không ghi).
    void this.loadEq();
  }

  // ------------------------------------------------------------------ EQ (M3)

  /** Có thể đọc nền lúc này không (không lưu, không đang ghi, không đọc chồng). */
  get canSync(): boolean {
    return this.status === 'connected' && !!this.driver && this.saving === null && !this.eqBusy && !this.eqLoading && !this.settingsLoading && !this.writer.busy;
  }

  get canWriteEq(): boolean {
    return !!this.driver && !this.readOnly && !this.eqBusy && this.saving === null;
  }

  async loadEq(opts: { silent?: boolean } = {}) {
    const d = this.driver;
    if (!d?.readEq || !d.capabilities.peq.implemented) return;
    this.eqLoading = true;
    try {
      await this.writer.flush(); // đọc sau khi các lệnh đang chờ đã gửi xong
      const prevPreset = this.eq?.presetId ?? null;
      this.eq = await d.readEq();
      this.eqHooks.loaded?.(prevPreset !== this.eq.presetId);
    } catch (err) {
      if (!opts.silent) this.reportError(err);
    } finally {
      this.eqLoading = false;
    }
  }

  /** Chạy một thao tác ghi EQ; lỗi thì báo và đọc lại từ DAC để UI khớp thiết bị. */
  private async eqOp(op: (d: DspDriver) => Promise<void>, opts: { dirty?: boolean; reload?: boolean } = {}) {
    const d = this.driver;
    if (!d || this.readOnly) return;
    this.eqBusy = true;
    try {
      await op(d);
      if (opts.dirty) this.eqDirty = true;
      if (opts.reload) await this.loadEq();
    } catch (err) {
      this.reportError(err);
      await this.loadEq();
    } finally {
      this.eqBusy = false;
    }
  }

  /** Áp dụng 1 band vào RAM (USER1). Chỉ gọi khi người dùng chốt giá trị (M4 sẽ thêm kéo realtime + throttle). */
  /** Có đang ở slot ghi được (USER1), EQ bật, không khoá ghi không. */
  get eqEditable(): boolean {
    const d = this.driver;
    const eq = this.eq;
    if (!d || !eq || !eq.eqEnabled || this.readOnly || this.saving) return false;
    return d.capabilities.presets.list.some((p) => p.id === eq.presetId && p.writable);
  }

  /**
   * Chỉnh 1 band (bảng số hoặc kéo đồ thị). Cập nhật UI ngay; lệnh ghi RAM đi qua hàng đợi realtime
   * (gộp, giữ giá trị mới nhất). Auto-pregain (nếu bật) hạ pregain khi cần.
   */
  updateBand(index: number, band: Band) {
    if (!this.eq || !this.eqEditable) return;
    const plain = { ...band };
    const bands = this.eq.bands.slice();
    bands[index] = plain;
    this.eq = { ...this.eq, bands };
    this.eqDirty = true;
    this.writer.schedule(`band${index}`, async () => {
      await this.driver?.applyBand?.(index, { ...plain });
    });
    if (this.autoPregain) this.applyAutoPregain();
    this.eqHooks.edited?.();
  }

  /** Áp dụng cả bộ EQ (preset, undo/redo, A/B) theo đường ghi realtime — chỉ khi đang ở USER1. */
  applySnapshotLive(s: EqSnapshot, autoPg = true) {
    if (!this.eq || !this.eqEditable) return;
    const bands = s.bands.map((b) => ({ ...b }));
    this.eq = { ...this.eq, pregain: s.pregain, bands };
    this.eqDirty = true;
    bands.forEach((b, i) =>
      this.writer.schedule(`band${i}`, async () => {
        await this.driver?.applyBand?.(i, { ...b });
      }),
    );
    const pg = s.pregain;
    this.writer.schedule('pregain', async () => {
      await this.driver?.applyPregain?.(pg);
    });
    if (autoPg && this.autoPregain) this.applyAutoPregain();
  }

  /** Ghi cả bộ EQ vào USER1 khi đang ở preset khác / EQ tắt (chọn USER1 trước). */
  async writeSnapshotToUser(s: EqSnapshot) {
    const d = this.driver;
    const userSlot = d?.capabilities.presets.list.find((p) => p.writable)?.id;
    if (!d || userSlot === undefined) return;
    const state: EqState = { presetId: userSlot, eqEnabled: true, pregain: s.pregain, bands: s.bands.map((b) => ({ ...b })) };
    await this.eqOp((dd) => dd.writeEq!(state), { dirty: true, reload: true });
    if (this.autoPregain) this.applyAutoPregain();
  }


  setPregain(db: number) {
    if (!this.eq || !this.eqEditable) return;
    this.eq = { ...this.eq, pregain: db };
    this.eqDirty = true;
    this.writer.schedule('pregain', async () => {
      await this.driver?.applyPregain?.(db);
    });
    this.eqHooks.edited?.();
  }

  setAutoPregain(on: boolean) {
    this.autoPregain = on;
    saveBool('eleventune.autoPregain', on);
    if (on) this.applyAutoPregain();
  }

  /** Hạ pregain nếu đỉnh EQ + pregain > 0 dB. Không bao giờ tăng. */
  private applyAutoPregain() {
    const d = this.driver;
    const eq = this.eq;
    if (!d || !eq || !this.eqEditable) return;
    const caps = d.capabilities;
    const next = computeAutoPregain(eq.pregain, eq.bands, caps.peq.designSampleRate, caps.pregain.min, caps.pregain.max);
    if (next < eq.pregain - 1e-9) this.setPregain(next);
  }

  private onLiveWriteError(err: unknown) {
    // Tránh dội thông báo khi đang kéo: báo tối đa 1 lần / 2 s, rồi đọc lại từ DAC cho khớp.
    const now = performance.now();
    if (now - this.lastLiveErrorAt > 2000) {
      this.lastLiveErrorAt = now;
      this.reportError(err);
      void this.loadEq();
    }
  }

  async selectPreset(id: number) {
    await this.eqOp((d) => d.selectPreset!(id), { reload: true });
  }

  async setEqEnabled(on: boolean) {
    await this.eqOp((d) => d.setEqEnabled!(on), { reload: true });
  }

  /** Chép preset đang xem (Vocal/Classic/Bass) sang USER1 rồi chọn USER1. Ghi RAM, chưa lưu flash. */
  async copyToUser1(userSlot: number) {
    if (!this.eq) return;
    // $state.snapshot: driver nhận object thuần, không phải proxy của Svelte.
    const src = $state.snapshot(this.eq) as EqState;
    await this.eqOp((d) => d.writeEq!({ ...src, presetId: userSlot, eqEnabled: true }), { dirty: true, reload: true });
    if (this.autoPregain) this.applyAutoPregain();
  }

  /**
   * "Lưu vào DAC": ghi flash (lệnh SAVE được await). Không đọc lại để kiểm tra (người dùng yêu cầu bỏ, 2026-11-30).
   * JA11 khởi động lại ngay sau SAVE → hiện nút "Kết nối lại" (trình duyệt mất quyền vì không có serial).
   */
  async saveToDac() {
    const d = this.driver;
    if (!d?.saveToDevice || !this.eq || this.readOnly || this.saving) return;
    await this.writer.flush(); // gửi nốt các lệnh realtime đang chờ trước khi lưu
    const eq = $state.snapshot(this.eq) as EqState;
    this.saveResult = null;
    this.savingKind = 'save';
    this.saving = 'writing';
    this.expectReconnect = true;
    this.addMark('Lưu vào DAC', true);
    let ticket: SaveTicket;
    try {
      ticket = await d.saveToDevice(eq);
    } catch (err) {
      this.expectReconnect = false;
      this.saving = null;
      this.reportError(err);
      return;
    }
    this.saveResult = { at: new Date() };
    this.eqDirty = false;
    this.startupEq = eq; // đã ghi flash → đây là trạng thái "ban đầu" mới

    if (ticket.reconnects) {
      await this.awaitRestart();
      return;
    }
    this.expectReconnect = false;
    this.saving = null;
  }

  /**
   * Sau một lệnh làm thiết bị khởi động lại (lưu flash, mic, UAC): chờ thiết bị rời USB;
   * desktop tự kết nối lại, nếu không được thì hiện nút "Kết nối lại". Thiết bị không rời USB → coi như xong.
   */
  private async awaitRestart(): Promise<void> {
    this.saving = 'waiting';
    const left = await this.waitUntil(() => this.status !== 'connected', SAVE_LEAVE_WAIT_MS);
    this.expectReconnect = false;
    if (left) {
      if (this.backend.autoReconnect && this.lastKnownKey) {
        this.saving = 'reconnecting';
        if (await this.reconnectAuto(SAVE_RETURN_WAIT_MS)) {
          this.saving = null;
          return;
        }
      }
      this.saving = 'needUser';
      return;
    }
    this.saving = null;
  }

  /**
   * Thoát app: trả EQ của DAC về trạng thái lúc kết nối (chỉ RAM, không ghi flash).
   * Bỏ qua nếu không đổi gì, đang khoá ghi, đang lưu, hoặc dongle không trả lời.
   */
  async restoreStartup(): Promise<void> {
    if (this.startupEq) await this.restoreEq(this.startupEq);
  }

  /** Ảnh chụp EQ hiện tại (để trả lại sau). */
  snapshotEq(): EqState | null {
    return this.eq ? ($state.snapshot(this.eq) as EqState) : null;
  }

  /** Gửi nốt các lệnh realtime đang chờ. */
  async flushWrites() {
    await this.writer.flush();
  }

  /** Trả DAC về một trạng thái EQ đã chụp (chỉ RAM). */
  async restoreEq(o: EqState, reload = false): Promise<void> {
    const d = this.driver;
    if (!d || !this.eq || this.readOnly || this.saving || this.noReply || this.status !== 'connected') return;
    await this.writer.flush();
    const cur = $state.snapshot(this.eq) as EqState;
    if (JSON.stringify(cur) === JSON.stringify(o)) return;
    const userSlot = d.capabilities.presets.list.find((p) => p.writable)?.id;
    try {
      if (o.presetId === userSlot && d.writeEq) await d.writeEq({ ...o, bands: o.bands.map((b) => ({ ...b })) });
      if (o.presetId !== null && o.presetId !== userSlot && cur.presetId !== o.presetId && d.selectPreset) await d.selectPreset(o.presetId);
      if (d.setEqEnabled) await d.setEqEnabled(o.eqEnabled);
    } catch (err) {
      console.error('[ElevenTune] Không trả được EQ:', err);
    }
    if (reload) await this.loadEq();
  }

  // ------------------------------------------------------------------ Cài đặt thiết bị (M6)

  /**
   * Đọc âm lượng / mic / UAC. Giá trị nào chưa đọc được thì thử lại tối đa 3 lần (cách 1,5 s) — trong lúc đó
   * giao diện hiện "Đang đọc…", hết lượt mới hiện "Không đọc được".
   */
  async loadSettings(opts: { silent?: boolean; attempts?: number; background?: boolean } = {}) {
    const d = this.driver;
    if (!d?.readSettings) {
      this.settings = null;
      return;
    }
    const attempts = opts.attempts ?? 3;
    // Đọc nền (định kỳ / khi quay lại cửa sổ): không bật "Đang đọc…" để giao diện không nháy.
    if (!opts.background) this.settingsLoading = true;
    try {
      for (let attempt = 0; attempt < attempts; attempt++) {
        if (attempt > 0) await sleep(1500);
        if (this.driver !== d) return;
        let r: DeviceSettingsState;
        try {
          r = await d.readSettings();
        } catch (err) {
          if (attempt === attempts - 1 && !opts.silent) this.reportError(err);
          continue;
        }
        if (this.driver !== d) return;
        // Người dùng vừa kéo âm lượng → giữ giá trị trên giao diện, không lấy số cũ từ DAC.
        if (performance.now() - this.lastVolumeChange < 2000 || this.writer.busy) r = { ...r, volume: this.settings?.volume ?? r.volume };
        const prev = this.settings;
        this.settings = {
          volume: r.volume ?? (attempt > 0 ? (prev?.volume ?? null) : null),
          mic: r.mic ?? (attempt > 0 ? (prev?.mic ?? null) : null),
          uacMode: r.uacMode ?? (attempt > 0 ? (prev?.uacMode ?? null) : null),
        };
        const s = this.settings;
        if (s.volume !== null && s.mic !== null && s.uacMode !== null) break;
      }
    } finally {
      if (this.driver === d) this.settingsLoading = false;
    }
  }

  /**
   * Âm lượng phần cứng — chỉ khi người dùng kéo/bấm (KHÔNG BAO GIỜ tự đổi khi kết nối).
   * Ghi qua hàng đợi "mới nhất thắng" để kéo thanh trượt không dội lệnh.
   */
  setVolume(value: number) {
    const d = this.driver;
    const caps = d?.capabilities.volume;
    if (!d?.setVolume || !caps?.implemented || this.readOnly || this.saving || !this.settings) return;
    const v = Math.round(Math.min(caps.max, Math.max(caps.min, value)));
    if (v === this.settings.volume) return;
    this.lastVolumeChange = performance.now();
    this.settings = { ...this.settings, volume: v };
    this.writer.schedule('volume', async () => {
      await this.driver?.setVolume?.(v);
    });
  }

  /** Mic: thiết bị kết nối lại sau mỗi lần ghi (Contour). */
  async setMic(on: boolean) {
    const d = this.driver;
    if (!d?.setMic) return;
    await this.runRestartingWrite('mic', () => d.setMic!(on), d.capabilities.mic.reconnectsAfterWrite);
  }

  /** UAC: thiết bị khởi động lại. Gọi sau khi người dùng đã xác nhận. */
  async setUacMode(mode: number) {
    const d = this.driver;
    if (!d?.setUacMode) return;
    await this.runRestartingWrite('uac', () => d.setUacMode!(mode), true);
  }

  private async runRestartingWrite(kind: 'mic' | 'uac', op: () => Promise<void>, expectsRestart: boolean) {
    if (!this.driver || this.readOnly || this.saving) return;
    await this.writer.flush();
    this.savingKind = kind;
    this.saving = 'writing';
    this.expectReconnect = expectsRestart;
    this.addMark(kind === 'mic' ? 'Đổi mic' : 'Đổi UAC', true);
    try {
      await op();
    } catch (err) {
      this.expectReconnect = false;
      this.saving = null;
      this.reportError(err);
      await this.loadSettings();
      return;
    }
    if (expectsRestart) await this.awaitRestart();
    else this.saving = null;
    // Thiết bị không khởi động lại (hoặc đã kết nối lại) → đọc lại để hiển thị đúng.
    if (this.status === 'connected' && this.saving === null) await this.loadSettings();
  }

  /** Desktop: dò lại thiết bị (cùng khoá) sau khi nó khởi động lại và kết nối, giữ nguyên tab. */
  private async reconnectAuto(timeoutMs: number): Promise<boolean> {
    const end = performance.now() + timeoutMs;
    while (performance.now() < end) {
      await sleep(400);
      let list: KnownDevice[];
      try {
        list = this.toKnown(await this.backend.list());
      } catch {
        continue;
      }
      // Cùng thiết bị; hoặc (đổi UAC làm đổi PID) thiết bị JA11 duy nhất đang cắm.
      const supported = list.filter((x) => x.ident.supported);
      const k = supported.find((x) => x.key === this.lastKnownKey) ?? (supported.length === 1 ? supported[0] : undefined);
      if (!k) continue;
      this.reconnectingAfterSave = true;
      try {
        await this.connectKnown(k);
      } finally {
        this.reconnectingAfterSave = false;
      }
      if (this.status === 'connected') return true;
    }
    return false;
  }

  /** Nút "Kết nối lại" sau khi lưu: mở hộp thoại chọn thiết bị (cần thao tác của người dùng) rồi kết nối, ở lại tab hiện tại. */
  async reconnectAfterSaveByUser() {
    try {
      const picked = this.toKnown(await this.backend.request());
      await this.refreshKnown();
      const g = picked.find((x) => x.ident.supported);
      if (!g) return; // người dùng huỷ hộp thoại → vẫn ở lớp phủ để bấm lại
      this.saving = null;
      this.reconnectingAfterSave = true;
      try {
        await this.connectKnown(g);
      } finally {
        this.reconnectingAfterSave = false;
      }
    } catch (err) {
      this.reportError(err);
    }
  }

  /** "Để sau": đóng lớp phủ. */
  closeSaveOverlay() {
    this.saving = null;
  }

  private async waitUntil(cond: () => boolean, timeoutMs: number): Promise<boolean> {
    const end = performance.now() + timeoutMs;
    while (performance.now() < end) {
      if (cond()) return true;
      await sleep(100);
    }
    return cond();
  }


  private updateDeviceSettings(next: DeviceSettings) {
    this.deviceSettings = next;
    try {
      this.settingsStore.set(next);
    } catch (err) {
      this.reportError(err);
    }
  }

  async disconnect() {
    const d = this.driver;
    this.cleanup();
    if (d) {
      try {
        await d.disconnect();
      } catch (err) {
        this.reportError(err);
      }
    }
  }

  private handleUnplug() {
    this.addMark('Thiết bị rời USB', true);
    this.cleanup();
    if (this.expectReconnect) return; // rời USB do SAVE — đang chờ quay lại
    this.notice = 'unplugged';
    void this.refreshKnown();
  }

  private cleanup() {
    this.offDisconnect?.();
    this.offDisconnect = null;
    this.offTraffic?.();
    this.offTraffic = null;
    this.driver = null;
    this.status = 'idle';
    this.info = null;
    this.firmware = null;
    this.readOnly = true;
    this.eq = null;
    this.settings = null;
    this.settingsLoading = false;
    this.noReply = false;
    this.connectedDescriptor = null;
    this.writer.clear();
    this.eqBusy = false;
  }
}

export const app = new AppState();

app.backend.onDevicesChanged(() => void app.onDevicesChanged());
