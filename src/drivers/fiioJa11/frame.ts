/**
 * Khung gói tin FiiO/JadeAudio (report ID 0x02). Xem docs/PROTOCOL_FIIO.md §2.
 * Hằng số lệnh lấy từ devicePEQ (fiioUsbHidHandler.js, 0BSD) và Contour (devices/fiio-ja11.json).
 *
 *   SET:   AA 0A 00 00 CMD LEN DATA… 00 EE
 *   GET:   BB 0B 00 00 CMD LEN ARGS… 00 EE
 *   REPLY: BB 0B 00 SEQ CMD LEN DATA… CRC EE  (+ đuôi rác)
 *
 * SEQ và CRC gửi đi = 0, như devicePEQ (JA11 vẫn trả lời).
 */

export const FIIO_REPORT_ID = 0x02;

const SET_H1 = 0xaa;
const SET_H2 = 0x0a;
const GET_H1 = 0xbb;
const GET_H2 = 0x0b;
const END = 0xee;

export const CMD = {
  VOLUME: 0x02,
  SAMPLE_RATE: 0x09,
  FIRMWARE: 0x0b,
  MIC: 0x12,
  BAND: 0x15,
  PRESET: 0x16,
  PREGAIN: 0x17,
  BAND_COUNT: 0x18,
  SAVE: 0x19,
  UAC: 0x20,
} as const;

/**
 * Allowlist lệnh cho JA11. Lệnh nào không nằm ở đây sẽ bị chặn ở tầng frame (quy tắc an toàn).
 * Đặc biệt CẤM: 0x21 (factory reset / save v2, mâu thuẫn), 0x1B, mọi lệnh boot/update.
 * Lệnh [xác minh] sẽ chỉ được thêm vào sau khi bắt gói tin và ghi vào PROTOCOL_FIIO.md.
 */
export const ALLOWED_GET = new Set<number>([
  CMD.VOLUME,
  CMD.SAMPLE_RATE,
  CMD.FIRMWARE,
  CMD.MIC,
  CMD.BAND,
  CMD.PRESET,
  CMD.PREGAIN,
  CMD.BAND_COUNT,
  CMD.UAC,
]);
// UAC (0x20): đã thấy chạy đúng cả hai chiều trên dongle thật (2026-11-30). UI có hộp thoại xác nhận vì thiết bị khởi động lại.
export const ALLOWED_SET = new Set<number>([CMD.BAND, CMD.PRESET, CMD.PREGAIN, CMD.BAND_COUNT, CMD.SAVE, CMD.VOLUME, CMD.MIC, CMD.UAC]);

export class FrameBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrameBlockedError';
  }
}

function checkByte(v: number) {
  if (!Number.isInteger(v) || v < 0 || v > 255) throw new RangeError(`Byte không hợp lệ: ${v}`);
}

export function buildGet(cmd: number, args: number[] = []): Uint8Array {
  if (!ALLOWED_GET.has(cmd)) throw new FrameBlockedError(`Lệnh đọc 0x${cmd.toString(16)} không có trong allowlist.`);
  args.forEach(checkByte);
  return new Uint8Array([GET_H1, GET_H2, 0, 0, cmd, args.length, ...args, 0, END]);
}

export function buildSet(cmd: number, data: number[]): Uint8Array {
  if (!ALLOWED_SET.has(cmd)) throw new FrameBlockedError(`Lệnh ghi 0x${cmd.toString(16)} không có trong allowlist.`);
  if (cmd === CMD.BAND_COUNT && data[0] !== 5) {
    // ja11-config gửi 0x18 ← 1 ("APPLY"), có thể đặt số band = 1. Xem PROTOCOL_FIIO.md §3.1.
    throw new FrameBlockedError('Chỉ cho phép đặt số band = 5.');
  }
  data.forEach(checkByte);
  return new Uint8Array([SET_H1, SET_H2, 0, 0, cmd, data.length, ...data, 0, END]);
}

export interface Reply {
  cmd: number;
  data: Uint8Array;
  /** CRC kèm theo (nếu có). Không bắt buộc đúng — xem PROTOCOL_FIIO.md §2. */
  crc: number | null;
}

/**
 * Parse reply. Trả null nếu không phải frame FiiO hợp lệ.
 * Chấp nhận cả dạng có CRC (… DATA CRC EE) và không CRC (… DATA EE, firmware model khác).
 */
export function parseReply(raw: Uint8Array): Reply | null {
  let p = raw;
  // hidapi (Tauri) để report ID ở byte đầu; WebHID thì không.
  if (p.length >= 3 && p[0] === FIIO_REPORT_ID && p[1] === GET_H1 && p[2] === GET_H2) p = p.subarray(1);
  if (p.length < 7 || p[0] !== GET_H1 || p[1] !== GET_H2) return null;
  const cmd = p[4];
  const len = p[5];
  if (p.length < 6 + len + 1) return null;
  const data = p.slice(6, 6 + len);
  if (p[6 + len + 1] === END) return { cmd, data, crc: p[6 + len] };
  if (p[6 + len] === END) return { cmd, data, crc: null };
  return null;
}

/** CRC-8/MAXIM (poly 0x31 phản xạ, init 0) — để ghi log/so sánh, không bắt buộc. */
export function crc8Maxim(bytes: ArrayLike<number>): number {
  let crc = 0;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0x8c : crc >>> 1;
  }
  return crc;
}

/** Firmware: JA11 trả 2 byte (major, minor) → "2.20"; model khác 3 byte → "x.y.z". */
export function decodeFirmware(data: Uint8Array): string | null {
  if (data.length === 2) return `${data[0]}.${String(data[1]).padStart(2, '0')}`;
  if (data.length >= 3) return `${data[0]}.${data[1]}.${data[2]}`;
  return null;
}

const RATES = [
  '32 kHz', '44.1 kHz', '48 kHz', '88.2 kHz', '96 kHz', '176.4 kHz', '192 kHz',
  '352.8 kHz', '384 kHz', '705.6 kHz', '768 kHz', 'DSD64', 'DSD128', 'DSD256', 'DSD512',
];

export function decodeSampleRate(data: Uint8Array): string | null {
  if (data.length < 1) return null;
  return RATES[data[0]] ?? `#${data[0]}`;
}

// ---- Mã hoá giá trị (PROTOCOL_FIIO.md §4) — dùng ở M3 ----

/** int16 có dấu, big-endian. */
export function int16BE(v: number): [number, number] {
  const u = v < 0 ? v + 0x10000 : v;
  return [(u >> 8) & 0xff, u & 0xff];
}

export function readInt16BE(hi: number, lo: number): number {
  const u = (hi << 8) | lo;
  return u & 0x8000 ? u - 0x10000 : u;
}

export function uint16BE(v: number): [number, number] {
  return [(v >> 8) & 0xff, v & 0xff];
}
