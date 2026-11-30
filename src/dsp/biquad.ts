/**
 * Biquad theo RBJ Audio EQ Cookbook (Robert Bristow-Johnson). Thuần, có unit test.
 *
 * Shelf dùng dạng Q (alpha = sin(w0)/(2Q)) — Contour đo trên JA11: shelf phát theo dạng Q,
 * dạng slope lệch 4,7 dB. DSP JA11 tính biquad ở ~192 kHz bất kể luồng (PROTOCOL_FIIO §4).
 */
import type { FilterType } from '../drivers/types';

export interface Biquad {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export function designBiquad(type: FilterType, freq: number, gainDb: number, q: number, fs: number): Biquad {
  const f = Math.min(Math.max(freq, 1), fs * 0.49);
  const Q = Math.max(q, 1e-3);
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * f) / fs;
  const cos = Math.cos(w0);
  const sin = Math.sin(w0);
  const alpha = sin / (2 * Q);
  const sqA = Math.sqrt(A);
  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  switch (type) {
    case 'LS':
      b0 = A * (A + 1 - (A - 1) * cos + 2 * sqA * alpha);
      b1 = 2 * A * (A - 1 - (A + 1) * cos);
      b2 = A * (A + 1 - (A - 1) * cos - 2 * sqA * alpha);
      a0 = A + 1 + (A - 1) * cos + 2 * sqA * alpha;
      a1 = -2 * (A - 1 + (A + 1) * cos);
      a2 = A + 1 + (A - 1) * cos - 2 * sqA * alpha;
      break;
    case 'HS':
      b0 = A * (A + 1 + (A - 1) * cos + 2 * sqA * alpha);
      b1 = -2 * A * (A - 1 + (A + 1) * cos);
      b2 = A * (A + 1 + (A - 1) * cos - 2 * sqA * alpha);
      a0 = A + 1 - (A - 1) * cos + 2 * sqA * alpha;
      a1 = 2 * (A - 1 - (A + 1) * cos);
      a2 = A + 1 - (A - 1) * cos - 2 * sqA * alpha;
      break;
    case 'LP':
      b0 = (1 - cos) / 2;
      b1 = 1 - cos;
      b2 = (1 - cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case 'HP':
      b0 = (1 + cos) / 2;
      b1 = -(1 + cos);
      b2 = (1 + cos) / 2;
      a0 = 1 + alpha;
      a1 = -2 * cos;
      a2 = 1 - alpha;
      break;
    case 'PK':
    default:
      b0 = 1 + alpha * A;
      b1 = -2 * cos;
      b2 = 1 - alpha * A;
      a0 = 1 + alpha / A;
      a1 = -2 * cos;
      a2 = 1 - alpha / A;
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Biên độ (dB) của biquad tại tần số f. */
export function magnitudeDb(bq: Biquad, f: number, fs: number): number {
  const w = (2 * Math.PI * f) / fs;
  const c1 = Math.cos(w);
  const s1 = Math.sin(w);
  const c2 = Math.cos(2 * w);
  const s2 = Math.sin(2 * w);
  const nr = bq.b0 + bq.b1 * c1 + bq.b2 * c2;
  const ni = -(bq.b1 * s1 + bq.b2 * s2);
  const dr = 1 + bq.a1 * c1 + bq.a2 * c2;
  const di = -(bq.a1 * s1 + bq.a2 * s2);
  const mag2 = (nr * nr + ni * ni) / (dr * dr + di * di);
  return 10 * Math.log10(Math.max(mag2, 1e-30));
}
