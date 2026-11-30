import type { HidDeviceDescriptor, HidTransport } from '../transport/HidTransport';
import { FiioJa11Driver } from './fiioJa11/FiioJa11Driver';
import { FIIO_REPORT_ID } from './fiioJa11/frame';
import type { DspDriver, FirmwareFamily } from './types';

/**
 * Chọn driver theo VID:PID + product string.
 * Phạm vi: CHỈ firmware JA11 — USB 2972:0102, product "JadeAudio JA11".
 * Mọi thiết bị khác → "Chưa hỗ trợ", KHÔNG gửi lệnh nào.
 * Kiến trúc vẫn giữ để sau này thêm driver khác (xem docs/FUTURE.md).
 */

export type UnsupportedReason = 'ja11-name-mismatch' | 'other-fiio' | 'ktmicro-stock' | 'other';

export interface Identification {
  family: FirmwareFamily;
  /** Có driver dùng được ngay không. */
  supported: boolean;
  /** Lý do không hỗ trợ (để UI giải thích). */
  reason?: UnsupportedReason;
  /** Giải thích ngắn cho người dùng. */
  message: string;
  create?: (t: HidTransport) => DspDriver;
}

export const VID_JA11 = 0x2972;
export const PID_JA11 = 0x0102;
/**
 * Cùng firmware JA11 khi đang ở chế độ UAC 1.0 (đã thấy trên thiết bị thật 2026-11-30: ghi 0x20 ← 0 → dongle
 * re-enumerate thành 2972:0101, tên vẫn "JadeAudio JA11", report descriptor giống hệt — report 0x02 vào/ra 20 byte).
 */
export const PID_JA11_UAC1 = 0x0101;
const JA11_PIDS = [PID_JA11, PID_JA11_UAC1];
export const PRODUCT_JA11 = 'JadeAudio JA11';
/** Chỉ dùng để giải thích khi người dùng cắm KT02H20 firmware gốc. Không có driver. */
const VID_KTMICRO_STOCK = 0x31b2;

export function identify(d: HidDeviceDescriptor): Identification {
  if (d.vendorId === VID_JA11 && JA11_PIDS.includes(d.productId)) {
    if (d.productName.trim() === PRODUCT_JA11) {
      return {
        family: 'fiio-ja11',
        supported: true,
        message: d.productId === PID_JA11_UAC1 ? 'Firmware JA11 (đang ở chế độ UAC 1.0).' : 'Firmware JA11.',
        create: (t) => new FiioJa11Driver(t),
      };
    }
    return {
      family: 'unknown',
      supported: false,
      reason: 'ja11-name-mismatch',
      message: `VID:PID giống JA11 nhưng tên sản phẩm là "${d.productName}", không phải "${PRODUCT_JA11}". Không gửi lệnh để tránh gửi nhầm.`,
    };
  }
  if (d.vendorId === VID_JA11) {
    return {
      family: 'unknown',
      supported: false,
      reason: 'other-fiio',
      message: `Thiết bị ${hex4(d.vendorId)}:${hex4(d.productId)} không chạy firmware JA11.`,
    };
  }
  if (d.vendorId === VID_KTMICRO_STOCK) {
    return {
      family: 'ktmicro-stock',
      supported: false,
      reason: 'ktmicro-stock',
      message: 'Thiết bị đang chạy firmware gốc KTMicro, không phải firmware JA11.',
    };
  }
  return { family: 'unknown', supported: false, reason: 'other', message: 'Thiết bị không chạy firmware JA11.' };
}

/**
 * WebHID có thể trả nhiều HIDDevice cho cùng một dongle (mỗi top-level collection một cái).
 * Chọn cái có output report đúng ID mà driver JA11 cần.
 */
export function pickInterface<T extends { descriptor: HidDeviceDescriptor }>(candidates: T[]): T | undefined {
  return (
    candidates.find((c) => c.descriptor.vendorId === VID_JA11 && c.descriptor.outputReportIds.includes(FIIO_REPORT_ID)) ??
    candidates.find((c) => c.descriptor.outputReportIds.length > 0) ??
    candidates[0]
  );
}

export function hex4(n: number): string {
  return n.toString(16).toUpperCase().padStart(4, '0');
}

export function vidPid(d: { vendorId: number; productId: number }): string {
  return `${hex4(d.vendorId)}:${hex4(d.productId)}`;
}
