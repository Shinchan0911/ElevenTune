/**
 * Mã hoá / giải mã EQ của JA11 (PROTOCOL_FIIO.md §3.1, §4). Thuần, có unit test.
 *
 * - Band: gain = dB×10 int16 BE, tần số Hz uint16 BE, Q = Q×100 uint16 BE, type 1 byte.
 * - Pregain: thanh ghi = pregain THỰC + 12 dB (firmware tự trừ 12 dB headroom cho USER1).
 * - Tần số: UI dùng tần số thực; thanh ghi = thực / hệ số (drivers/freqFactor.ts).
 * - Mọi giá trị được clamp theo capabilities trước khi mã hoá.
 */
import { fromDeviceFreq, toDeviceFreq } from '../freqFactor';
import type { Band, Capabilities, FilterType } from '../types';
import { int16BE, readInt16BE, uint16BE } from './frame';

export interface BandRegisters {
  gainTenths: number;
  freq: number;
  qHundredths: number;
  type: number;
}

export interface EqRegisters {
  slot: number;
  pregainTenths: number;
  bands: BandRegisters[];
}

/** Thanh ghi pregain = thực + 12 dB → +120 phần mười. */
export const PREGAIN_OFFSET_TENTHS = 120;
/** Dải thanh ghi pregain firmware nhận (FiiO web: JA11 global gain −12..+12). */
export const PREGAIN_REG_MIN = -120;
export const PREGAIN_REG_MAX = 120;

const TYPE_CODE: Record<FilterType, number> = { PK: 0, LS: 1, HS: 2, LP: 4, HP: 5 };
const CODE_TYPE: Record<number, FilterType> = { 0: 'PK', 1: 'LS', 2: 'HS', 4: 'LP', 5: 'HP' };

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function typeCode(t: FilterType): number {
  return TYPE_CODE[t];
}

/** Mã loại filter → FilterType; mã lạ (3 = BP, 6 = AP phát phẳng trên JA11) → null. */
export function codeType(code: number): FilterType | null {
  return CODE_TYPE[code] ?? null;
}

export function encodeBand(b: Band, factor: number, caps: Capabilities['peq']): BandRegisters {
  const gain = b.enabled ? clamp(Number.isFinite(b.gain) ? b.gain : 0, caps.gain.min, caps.gain.max) : 0;
  const q = clamp(Number.isFinite(b.q) ? b.q : 1, caps.q.min, caps.q.max);
  const freqReal = Number.isFinite(b.freq) ? b.freq : 1000;
  return {
    gainTenths: Math.round(gain * 10),
    freq: toDeviceFreq(freqReal, factor, caps.freq.min, caps.freq.max),
    qHundredths: Math.round(q * 100),
    type: TYPE_CODE[b.type] ?? 0,
  };
}

export function decodeBand(r: BandRegisters, factor: number): Band {
  const type = codeType(r.type);
  if (type === null) console.warn(`[ElevenTune] Loại filter lạ ${r.type} — hiển thị như PK.`);
  return {
    type: type ?? 'PK',
    freq: fromDeviceFreq(r.freq, factor),
    gain: r.gainTenths / 10,
    q: r.qHundredths / 100,
    enabled: true,
  };
}

/** Dữ liệu (8 byte) cho lệnh SET 0x15. */
export function bandPayload(index: number, r: BandRegisters): number[] {
  return [index, ...int16BE(r.gainTenths), ...uint16BE(r.freq), ...uint16BE(r.qHundredths), r.type];
}

/** Giải mã dữ liệu reply 0x15 (8 byte). */
export function parseBandData(d: ArrayLike<number>): { index: number; regs: BandRegisters } | null {
  if (d.length < 8) return null;
  return {
    index: d[0],
    regs: {
      gainTenths: readInt16BE(d[1], d[2]),
      freq: (d[3] << 8) | d[4],
      qHundredths: (d[5] << 8) | d[6],
      type: d[7],
    },
  };
}

/** Pregain thực (dB) → thanh ghi (phần mười dB). Làm tròn XUỐNG: nhỏ hơn, không bao giờ to hơn. */
export function encodePregain(realDb: number, caps: Capabilities['pregain']): number {
  const real = clamp(Number.isFinite(realDb) ? realDb : caps.min, caps.min, caps.max);
  const reg = Math.floor(real * 10 + 1e-6) + PREGAIN_OFFSET_TENTHS;
  return clamp(reg, PREGAIN_REG_MIN, PREGAIN_REG_MAX);
}

export function decodePregain(regTenths: number): number {
  return (regTenths - PREGAIN_OFFSET_TENTHS) / 10;
}

export function pregainPayload(regTenths: number): number[] {
  return int16BE(regTenths);
}

/** So sánh thanh ghi mong đợi với thanh ghi đọc lại. Trả danh sách khác biệt (rỗng = khớp). */
export function diffRegisters(expected: EqRegisters, actual: EqRegisters): string[] {
  const out: string[] = [];
  if (expected.slot !== actual.slot) out.push(`Preset khởi động: mong đợi ${expected.slot}, đọc được ${actual.slot}`);
  if (expected.pregainTenths !== actual.pregainTenths) {
    out.push(`Pregain: mong đợi ${decodePregain(expected.pregainTenths)} dB, đọc được ${decodePregain(actual.pregainTenths)} dB`);
  }
  if (expected.bands.length !== actual.bands.length) {
    out.push(`Số band: mong đợi ${expected.bands.length}, đọc được ${actual.bands.length}`);
  }
  expected.bands.forEach((e, i) => {
    const a = actual.bands[i];
    if (!a) return;
    const fields: string[] = [];
    if (e.freq !== a.freq) fields.push(`tần số ${e.freq}→${a.freq} Hz`);
    if (e.gainTenths !== a.gainTenths) fields.push(`gain ${e.gainTenths / 10}→${a.gainTenths / 10} dB`);
    if (e.qHundredths !== a.qHundredths) fields.push(`Q ${e.qHundredths / 100}→${a.qHundredths / 100}`);
    if (e.type !== a.type) fields.push(`loại ${e.type}→${a.type}`);
    if (fields.length) out.push(`Band ${i + 1}: ${fields.join(', ')}`);
  });
  return out;
}
