import {
  HidError,
  type HidDeviceDescriptor,
  type HidTransport,
  type InputListener,
  type TrafficListener,
} from './HidTransport';

export function isWebHidSupported(): boolean {
  return typeof navigator !== 'undefined' && 'hid' in navigator && !!navigator.hid;
}

export function describeHidDevice(device: HIDDevice): HidDeviceDescriptor {
  const outputReportIds = new Set<number>();
  const inputReportIds = new Set<number>();
  for (const c of device.collections ?? []) {
    for (const r of c.outputReports ?? []) if (r.reportId !== undefined) outputReportIds.add(r.reportId);
    for (const r of c.inputReports ?? []) if (r.reportId !== undefined) inputReportIds.add(r.reportId);
  }
  return {
    vendorId: device.vendorId,
    productId: device.productId,
    productName: device.productName ?? '',
    serial: null,
    outputReportIds: [...outputReportIds].sort((a, b) => a - b),
    inputReportIds: [...inputReportIds].sort((a, b) => a - b),
  };
}

/**
 * Bộ lọc khi gọi navigator.hid.requestDevice.
 * 2972 = thiết bị chạy firmware JA11. 31B2 (KT02H20 firmware gốc) vẫn cho chọn
 * CHỈ để hiện màn hình "Chưa hỗ trợ" với giải thích — app không gửi lệnh nào tới nó.
 */
export const HID_FILTERS: HIDDeviceFilter[] = [{ vendorId: 0x2972 }, { vendorId: 0x31b2 }];

function wrapError(code: 'open-failed' | 'send-failed', err: unknown): HidError {
  const name = (err as { name?: string })?.name ?? '';
  const msg = (err as { message?: string })?.message ?? String(err);
  if (code === 'open-failed') {
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      return new HidError('not-allowed', `Trình duyệt từ chối truy cập thiết bị (${name}).`, err);
    }
    return new HidError(
      'open-failed',
      `Không mở được thiết bị: ${msg}. Có thể một tab khác, web FiiO Control hoặc app khác đang giữ thiết bị — hãy đóng chúng rồi thử lại.`,
      err,
    );
  }
  return new HidError('send-failed', `Gửi lệnh HID thất bại: ${msg}. Thiết bị có thể vừa bị rút ra hoặc đang khởi động lại.`, err);
}

export class WebHidTransport implements HidTransport {
  readonly descriptor: HidDeviceDescriptor;
  private inputListeners = new Set<InputListener>();
  private trafficListeners = new Set<TrafficListener>();
  private disconnectListeners = new Set<() => void>();
  private readonly handleInput = (e: HIDInputReportEvent) => {
    const data = new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength).slice();
    this.emitTraffic('rx', e.reportId, data);
    for (const l of this.inputListeners) {
      try {
        l(e.reportId, data);
      } catch (err) {
        console.error('[ElevenTune] input listener lỗi:', err);
      }
    }
  };
  private readonly handleDisconnect = (e: HIDConnectionEvent) => {
    if (e.device === this.device) {
      for (const l of this.disconnectListeners) l();
    }
  };

  constructor(public readonly device: HIDDevice) {
    this.descriptor = describeHidDevice(device);
  }

  get isOpen(): boolean {
    return this.device.opened;
  }

  async open(): Promise<void> {
    if (!isWebHidSupported()) throw new HidError('unsupported', 'Trình duyệt này không hỗ trợ WebHID. Hãy dùng Chrome hoặc Edge.');
    try {
      if (!this.device.opened) await this.device.open();
    } catch (err) {
      throw wrapError('open-failed', err);
    }
    this.device.addEventListener('inputreport', this.handleInput);
    navigator.hid.addEventListener('disconnect', this.handleDisconnect);
  }

  async close(): Promise<void> {
    this.device.removeEventListener('inputreport', this.handleInput);
    navigator.hid?.removeEventListener('disconnect', this.handleDisconnect);
    if (this.device.opened) {
      try {
        await this.device.close();
      } catch (err) {
        // Đóng lỗi không chặn luồng, nhưng vẫn báo rõ ra console.
        console.warn('[ElevenTune] Đóng thiết bị lỗi:', err);
      }
    }
  }

  async sendReport(reportId: number, data: Uint8Array): Promise<void> {
    if (!this.device.opened) throw new HidError('not-open', 'Thiết bị chưa được mở.');
    this.emitTraffic('tx', reportId, data);
    try {
      // Gửi đúng độ dài gói như devicePEQ (đã chạy trên JA11), không tự đệm.
      await this.device.sendReport(reportId, data as Uint8Array<ArrayBuffer>);
    } catch (err) {
      throw wrapError('send-failed', err);
    }
  }

  receive(
    match?: (reportId: number, data: Uint8Array) => boolean,
    timeoutMs = 1000,
  ): Promise<{ reportId: number; data: Uint8Array }> {
    return new Promise((resolve, reject) => {
      const off = this.onInput((reportId, data) => {
        if (match && !match(reportId, data)) return;
        clearTimeout(timer);
        off();
        resolve({ reportId, data });
      });
      const timer = setTimeout(() => {
        off();
        reject(new HidError('timeout', `Thiết bị không trả lời sau ${timeoutMs} ms.`));
      }, timeoutMs);
    });
  }

  onInput(listener: InputListener): () => void {
    this.inputListeners.add(listener);
    return () => this.inputListeners.delete(listener);
  }

  onTraffic(listener: TrafficListener): () => void {
    this.trafficListeners.add(listener);
    return () => this.trafficListeners.delete(listener);
  }

  onDisconnect(listener: () => void): () => void {
    this.disconnectListeners.add(listener);
    return () => this.disconnectListeners.delete(listener);
  }

  private emitTraffic(direction: 'tx' | 'rx', reportId: number, data: Uint8Array) {
    const t = { direction, reportId, data: data.slice(), time: performance.now() };
    for (const l of this.trafficListeners) l(t);
  }
}

/** Danh sách thiết bị đã được cấp quyền trước đó (không cần hộp thoại). */
export async function listAuthorizedDevices(): Promise<HIDDevice[]> {
  if (!isWebHidSupported()) return [];
  return navigator.hid.getDevices();
}

/** Mở hộp thoại chọn thiết bị của trình duyệt. Trả về [] nếu người dùng huỷ. */
export async function requestDevices(): Promise<HIDDevice[]> {
  if (!isWebHidSupported()) throw new HidError('unsupported', 'Trình duyệt này không hỗ trợ WebHID. Hãy dùng Chrome hoặc Edge (máy tính hoặc Android).');
  try {
    return await navigator.hid.requestDevice({ filters: HID_FILTERS });
  } catch (err) {
    throw new HidError('not-allowed', `Không mở được hộp thoại chọn thiết bị: ${(err as Error)?.message ?? err}`, err);
  }
}
