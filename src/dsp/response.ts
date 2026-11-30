/**
 * Đáp tần tổng của các band PEQ và auto-pregain. Thuần, có unit test.
 */
import type { Band } from '../drivers/types';
import { designBiquad, magnitudeDb, type Biquad } from './biquad';

/** n tần số chia đều theo log từ min tới max. */
export function logFreqs(n: number, min = 20, max = 20000): number[] {
  const out: number[] = [];
  const lo = Math.log10(min);
  const hi = Math.log10(max);
  for (let i = 0; i < n; i++) out.push(Math.pow(10, lo + ((hi - lo) * i) / (n - 1)));
  return out;
}

/** Band có ảnh hưởng tới đáp tần không (band tắt được gửi với gain 0 → phẳng với PK/shelf). */
export function bandActive(b: Band): boolean {
  if (!b.enabled) return false;
  if (b.type === 'LP' || b.type === 'HP') return true;
  return Math.abs(b.gain) > 1e-9;
}

export function bandBiquad(b: Band, fs: number): Biquad {
  return designBiquad(b.type, b.freq, b.gain, b.q, fs);
}

/** Đáp tần (dB) của 1 band tại các tần số. */
export function bandResponse(b: Band, fs: number, freqs: number[]): number[] {
  if (!bandActive(b)) return freqs.map(() => 0);
  const bq = bandBiquad(b, fs);
  return freqs.map((f) => magnitudeDb(bq, f, fs));
}

/** Đáp tần tổng (dB) — tổng các band, CHƯA cộng pregain. */
export function totalResponse(bands: Band[], fs: number, freqs: number[]): number[] {
  const out = freqs.map(() => 0);
  for (const b of bands) {
    if (!bandActive(b)) continue;
    const bq = bandBiquad(b, fs);
    for (let i = 0; i < freqs.length; i++) out[i] += magnitudeDb(bq, freqs[i], fs);
  }
  return out;
}

/**
 * Mức tăng lớn nhất của đường EQ trong 20 Hz–20 kHz (dB, có thể âm).
 * Lưới dày + thêm đúng tần số trung tâm của từng band để không bỏ lỡ đỉnh hẹp.
 */
export function peakGain(bands: Band[], fs: number): number {
  const grid = logFreqs(768);
  for (const b of bands) if (b.freq >= 20 && b.freq <= 20000) grid.push(b.freq);
  return Math.max(...totalResponse(bands, fs, grid));
}

/**
 * Auto-pregain chống clip: nếu (đỉnh EQ + pregain) > 0 dB thì HẠ pregain xuống −đỉnh.
 * KHÔNG BAO GIỜ tự tăng pregain (không tự làm to hơn — an toàn thính giác).
 * Làm tròn xuống 0,1 dB, kẹp trong [min, max].
 */
export function autoPregain(current: number, bands: Band[], fs: number, min: number, max: number): number {
  const peak = peakGain(bands, fs);
  const needed = -Math.max(0, peak);
  if (current <= needed + 1e-9) return current;
  const v = Math.floor(needed * 10 + 1e-6) / 10;
  return Math.min(max, Math.max(min, v));
}
