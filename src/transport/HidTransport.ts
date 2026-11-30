/**
 * Lớp transport: chỉ biết gửi/nhận report HID thô. Không biết gì về lệnh DSP.
 * Implementation: WebHidTransport (trình duyệt), TauriHidTransport (M7, crate hidapi).
 */

/** Mô tả một thiết bị HID trước khi mở (lấy từ USB descriptor). */
export interface HidDeviceDescriptor {
  vendorId: number;
  productId: number;
  productName: string;
  /** Số serial USB nếu có (desktop/hidapi; WebHID không cung cấp). */
  serial?: string | null;
  /** Số interface USB của cổng HID (desktop/hidapi). JA11: 2 bình thường, 3 khi đang có cổng micro. */
  interfaceNumber?: number;
  /** Report ID của output report mà interface này có (dùng để chọn đúng collection). */
  outputReportIds: number[];
  inputReportIds: number[];
}

/** Một lượt gửi/nhận — dùng cho HID Logger (M2). */
export interface HidTraffic {
  direction: 'tx' | 'rx';
  reportId: number;
  data: Uint8Array;
  /** performance.now() lúc gửi/nhận */
  time: number;
}

export type InputListener = (reportId: number, data: Uint8Array) => void;
export type TrafficListener = (t: HidTraffic) => void;

export interface HidTransport {
  readonly descriptor: HidDeviceDescriptor;
  readonly isOpen: boolean;
  open(): Promise<void>;
  close(): Promise<void>;
  /** Gửi output report. `data` KHÔNG gồm report ID. */
  sendReport(reportId: number, data: Uint8Array): Promise<void>;
  /**
   * Chờ input report đầu tiên thoả `match` (hoặc bất kỳ nếu không truyền), hết `timeoutMs` thì reject.
   * Đăng ký listener TRƯỚC khi gửi lệnh để không lỡ reply.
   */
  receive(match?: (reportId: number, data: Uint8Array) => boolean, timeoutMs?: number): Promise<{ reportId: number; data: Uint8Array }>;
  /** Đăng ký nghe mọi input report. Trả về hàm huỷ đăng ký. */
  onInput(listener: InputListener): () => void;
  /** Đăng ký nghe mọi lượt TX/RX (HID Logger). Trả về hàm huỷ đăng ký. */
  onTraffic(listener: TrafficListener): () => void;
  /** Gọi khi thiết bị bị rút ra / rời USB. */
  onDisconnect(listener: () => void): () => void;
}

/** Lỗi HID có thông điệp rõ ràng cho người dùng. */
export class HidError extends Error {
  constructor(
    public readonly code: HidErrorCode,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'HidError';
  }
}

export type HidErrorCode =
  | 'unsupported' // trình duyệt không có WebHID
  | 'not-allowed' // người dùng huỷ / chưa cấp quyền
  | 'open-failed' // thiết bị đang bị app khác chiếm
  | 'not-open'
  | 'send-failed'
  | 'timeout'
  | 'disconnected'
  | 'blocked' // lệnh bị chặn bởi quy tắc an toàn
  | 'protocol'; // trả lời sai định dạng

export function toHex(data: Uint8Array | number[], sep = ' '): string {
  return Array.from(data, (b) => b.toString(16).padStart(2, '0')).join(sep);
}
