/**
 * Gom nhiều band PEQ (ví dụ AutoEQ 10 band) xuống `count` band (JA11: 5) sao cho đường cong gần nhất.
 *
 * Cách làm:
 * 1. Chọn `count` band "nặng" nhất (diện tích |dB| lớn nhất trên lưới log) làm điểm xuất phát.
 * 2. Tối ưu từng tham số (log tần số, gain, log Q) bằng coordinate descent, bước co dần,
 *    để giảm sai số RMS (dB) so với đường gốc trên lưới log 20 Hz–20 kHz.
 * Thuần, có unit test. Kết quả luôn nằm trong giới hạn thiết bị.
 */
import type { Band, Range } from '../drivers/types';
import { bandActive, logFreqs, totalResponse } from './response';

export interface FitLimits {
  freq: { min: number; max: number };
  gain: Range;
  q: Range;
}

export interface FitResult {
  bands: Band[];
  /** Sai số RMS (dB) giữa đường mới và đường gốc. */
  rmsDb: number;
  /** Sai số lớn nhất (dB). */
  maxDb: number;
  /** Có phải gom (số band gốc > count) không. */
  reduced: boolean;
  originalCount: number;
}

const GRID = logFreqs(96);
/** Trọng số: ưu tiên 20 Hz–10 kHz (dải tai nghe nghe rõ, AutoEQ cũng tin cậy hơn). */
const WEIGHTS = GRID.map((f) => (f <= 10000 ? 1 : 0.4));

function clampBand(b: Band, lim: FitLimits): Band {
  return {
    ...b,
    freq: Math.round(Math.min(lim.freq.max, Math.max(lim.freq.min, b.freq))),
    gain: Math.round(Math.min(lim.gain.max, Math.max(lim.gain.min, b.gain)) * 10) / 10,
    q: Math.round(Math.min(lim.q.max, Math.max(lim.q.min, b.q)) * 100) / 100,
  };
}

function errorStats(target: number[], bands: Band[], fs: number): { rms: number; max: number; weighted: number } {
  const r = totalResponse(bands, fs, GRID);
  let se = 0;
  let wse = 0;
  let wsum = 0;
  let max = 0;
  for (let i = 0; i < GRID.length; i++) {
    const d = r[i] - target[i];
    se += d * d;
    wse += WEIGHTS[i] * d * d;
    wsum += WEIGHTS[i];
    max = Math.max(max, Math.abs(d));
  }
  return { rms: Math.sqrt(se / GRID.length), max, weighted: Math.sqrt(wse / wsum) };
}

const DEFAULT_FREQS = [100, 300, 1000, 3000, 10000];
const flat = (i: number): Band => ({ type: 'PK', freq: DEFAULT_FREQS[i] ?? 1000, gain: 0, q: 0.71, enabled: true });

export function fitBands(src: Band[], count: number, lim: FitLimits, fs: number): FitResult {
  const active = src.filter(bandActive);
  const target = totalResponse(active, fs, GRID);
  const originalCount = active.length;

  // Trường hợp đơn giản: đủ chỗ → chỉ clamp và thêm band phẳng.
  if (active.length <= count) {
    const bands = active.map((b) => clampBand(b, lim));
    while (bands.length < count) bands.push(flat(bands.length));
    const e = errorStats(target, bands, fs);
    return { bands, rmsDb: e.rms, maxDb: e.max, reduced: false, originalCount };
  }

  // 1. Chọn band nặng nhất.
  const weight = (b: Band) => totalResponse([b], fs, GRID).reduce((s, v) => s + Math.abs(v), 0);
  let bands = active
    .map((b) => ({ b, w: weight(b) }))
    .sort((a, z) => z.w - a.w)
    .slice(0, count)
    .map(({ b }) => clampBand(b, lim))
    .sort((a, z) => a.freq - z.freq);

  // 2. Coordinate descent.
  let best = errorStats(target, bands, fs).weighted;
  let steps = { lf: 0.08, g: 1.0, lq: 0.15 };
  for (let round = 0; round < 60; round++) {
    let improved = false;
    for (let i = 0; i < bands.length; i++) {
      const isPass = bands[i].type === 'LP' || bands[i].type === 'HP';
      const tries: ((b: Band, s: number) => Band)[] = [
        (b, s) => ({ ...b, freq: b.freq * Math.pow(10, s * steps.lf) }),
        (b, s) => ({ ...b, q: b.q * Math.pow(10, s * steps.lq) }),
      ];
      if (!isPass) tries.push((b, s) => ({ ...b, gain: b.gain + s * steps.g }));
      for (const mk of tries) {
        for (const sgn of [1, -1]) {
          const cand = bands.slice();
          cand[i] = clampBand(mk(bands[i], sgn), lim);
          const e = errorStats(target, cand, fs).weighted;
          if (e < best - 1e-6) {
            best = e;
            bands = cand;
            improved = true;
          }
        }
      }
    }
    if (!improved) {
      steps = { lf: steps.lf / 2, g: steps.g / 2, lq: steps.lq / 2 };
      if (steps.g < 0.05) break;
    }
  }
  bands.sort((a, z) => a.freq - z.freq);
  const e = errorStats(target, bands, fs);
  return { bands, rmsDb: e.rms, maxDb: e.max, reduced: true, originalCount };
}
