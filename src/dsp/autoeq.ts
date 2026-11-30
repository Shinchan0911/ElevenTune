/**
 * AutoEQ: từ đáp tần đo của tai nghe (CSV) + đường mục tiêu → 5 band PEQ cho JA11.
 * Thuần, chạy cục bộ, không gọi mạng. Dữ liệu đo do người dùng tự chọn (squig.link, AutoEQ, tự đo…).
 */
import { AppError } from '../i18n/errors';
import type { Band, FilterType } from '../drivers/types';
import { designBiquad, magnitudeDb } from './biquad';
import { logFreqs, peakGain } from './response';

export interface FrPoint {
  f: number;
  db: number;
}

/** Đọc CSV/TXT đáp tần: mỗi dòng "tần số, dB" (dấu phẩy, chấm phẩy, tab hoặc khoảng trắng). Bỏ dòng tiêu đề. */
export function parseFrCsv(text: string): FrPoint[] {
  const pts: FrPoint[] = [];
  for (const line of text.split(/\r?\n/)) {
    const cells = line.trim().split(/[\s,;]+/).filter(Boolean);
    if (cells.length < 2) continue;
    const f = Number(cells[0]);
    const db = Number(cells[1]);
    if (!Number.isFinite(f) || !Number.isFinite(db) || f <= 0) continue;
    pts.push({ f, db });
  }
  pts.sort((a, b) => a.f - b.f);
  const uniq = pts.filter((p, i) => i === 0 || p.f > pts[i - 1].f);
  if (uniq.length < 10) throw new AppError('err.frTooFew');
  if (uniq[0].f > 200 || uniq[uniq.length - 1].f < 5000) throw new AppError('err.frRange');
  return uniq;
}

/** Nội suy tuyến tính theo log tần số (ngoài vùng dữ liệu: giữ giá trị biên). */
export function interpolate(pts: FrPoint[], freqs: number[]): number[] {
  const lf = pts.map((p) => Math.log(p.f));
  let j = 0;
  return freqs.map((f) => {
    const x = Math.log(f);
    if (x <= lf[0]) return pts[0].db;
    if (x >= lf[lf.length - 1]) return pts[pts.length - 1].db;
    while (j < lf.length - 2 && lf[j + 1] < x) j++;
    while (j > 0 && lf[j] > x) j--;
    const t = (x - lf[j]) / (lf[j + 1] - lf[j]);
    return pts[j].db + t * (pts[j + 1].db - pts[j].db);
  });
}

/** Làm mượt theo phân số octave (trung bình trượt trên lưới log). */
export function smooth(freqs: number[], v: number[], octave = 1 / 6): number[] {
  const half = octave / 2;
  const lo = freqs.map((f) => f * Math.pow(2, -half));
  const hi = freqs.map((f) => f * Math.pow(2, half));
  return v.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = 0; k < freqs.length; k++) {
      if (freqs[k] >= lo[i] && freqs[k] <= hi[i]) {
        s += v[k];
        n++;
      }
    }
    return n ? s / n : v[i];
  });
}

// ------------------------------------------------------------------ đường mục tiêu

export type TargetId = 'iem' | 'overear' | 'flat';

/** Mục tiêu dựng bằng shelf/peak — GẦN ĐÚNG kiểu Harman, không phải dữ liệu gốc. */
const TARGET_SHAPES: Record<TargetId, Band[]> = {
  iem: [
    { type: 'LS', freq: 105, gain: 8, q: 0.71, enabled: true },
    { type: 'PK', freq: 2800, gain: 9, q: 0.9, enabled: true },
    { type: 'PK', freq: 5800, gain: -2.5, q: 2, enabled: true },
    { type: 'HS', freq: 9000, gain: -3, q: 0.71, enabled: true },
  ],
  overear: [
    { type: 'LS', freq: 105, gain: 5.5, q: 0.71, enabled: true },
    { type: 'PK', freq: 2900, gain: 10, q: 1, enabled: true },
    { type: 'PK', freq: 6000, gain: -2, q: 2, enabled: true },
    { type: 'HS', freq: 10000, gain: -4, q: 0.71, enabled: true },
  ],
  flat: [],
};

export interface TargetOptions {
  /** Tăng bass (dB): low shelf ở `bassFreq` (mặc định 105 Hz), Q `bassQ` (0,7). */
  bass?: number;
  bassFreq?: number;
  bassQ?: number;
  /** Tăng treble (dB): high shelf ở `trebleFreq` (mặc định 10 kHz), Q `trebleQ` (0,7). */
  treble?: number;
  trebleFreq?: number;
  trebleQ?: number;
  /** Nghiêng cả đường (dB/octave, quanh 1 kHz): dương = sáng hơn. */
  tilt?: number;
}

const FS = 192000;

function shapeResponse(bands: Band[], freqs: number[]): number[] {
  const out = freqs.map(() => 0);
  for (const b of bands) {
    if (Math.abs(b.gain) < 1e-9) continue;
    const bq = designBiquad(b.type, b.freq, b.gain, b.q, FS);
    for (let i = 0; i < freqs.length; i++) out[i] += magnitudeDb(bq, freqs[i], FS);
  }
  return out;
}

export function targetCurve(id: TargetId | FrPoint[], freqs: number[], opt: TargetOptions = {}): number[] {
  const base = Array.isArray(id) ? interpolate(id, freqs) : shapeResponse(TARGET_SHAPES[id], freqs);
  const shelves = shapeResponse(
    [
      { type: 'LS', freq: opt.bassFreq ?? 105, gain: opt.bass ?? 0, q: opt.bassQ ?? 0.7, enabled: true },
      { type: 'HS', freq: opt.trebleFreq ?? 10000, gain: opt.treble ?? 0, q: opt.trebleQ ?? 0.7, enabled: true },
    ],
    freqs,
  );
  const tilt = opt.tilt ?? 0;
  return base.map((v, i) => v + shelves[i] + tilt * Math.log2(freqs[i] / 1000));
}

// ------------------------------------------------------------------ fit

export interface AutoEqLimits {
  freq: { min: number; max: number };
  gain: { min: number; max: number };
  q: { min: number; max: number };
}

export interface AutoEqOptions {
  bands?: number;
  /** Mức tăng tối đa cho phép của đường sửa (dB). */
  maxBoost?: number;
  limits?: AutoEqLimits;
  fs?: number;
  /** Làm mượt số đo (octave). Mặc định 1/6. */
  smoothing?: number;
  /** Làm mượt vùng treble (octave), trên vùng chuyển tiếp. Mặc định = smoothing. */
  trebleSmoothing?: number;
  /** Vùng chuyển tiếp từ làm mượt thường sang làm mượt treble (Hz). Mặc định 6000–8000. */
  transition?: [number, number];
  /** Nhân mức sửa ở vùng treble (0–2). Mặc định 1. */
  trebleGainMult?: number;
  /** Độ dốc tối đa của đường sửa (dB/octave). Mặc định không giới hạn. */
  maxSlope?: number;
}

/** Trọng số vùng treble: 0 dưới vùng chuyển tiếp, 1 trên, nội suy theo log tần số ở giữa. */
function trebleBlend(f: number, [a, b]: [number, number]): number {
  if (f <= a) return 0;
  if (f >= b || b <= a) return 1;
  return Math.log(f / a) / Math.log(b / a);
}

/** Giới hạn độ dốc (dB/octave) theo hai chiều, giữ nguyên các điểm thấp nhất. */
export function limitSlope(freqs: number[], v: number[], maxSlope: number): number[] {
  if (!Number.isFinite(maxSlope) || maxSlope <= 0) return v.slice();
  const out = v.slice();
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 1; i < out.length; i++) {
      const lim = maxSlope * Math.log2(freqs[i] / freqs[i - 1]);
      if (out[i] - out[i - 1] > lim) out[i] = out[i - 1] + lim;
    }
    for (let i = out.length - 2; i >= 0; i--) {
      const lim = maxSlope * Math.log2(freqs[i + 1] / freqs[i]);
      if (out[i] - out[i + 1] > lim) out[i] = out[i + 1] + lim;
    }
  }
  return out;
}

/** Đáp tần (dB) của một bộ band trên lưới tần số. */
export function bandsResponse(bands: Band[], freqs: number[], fs = FS): number[] {
  const out = freqs.map(() => 0);
  for (const b of bands) {
    if (b.enabled === false || Math.abs(b.gain) < 1e-9) continue;
    const bq = designBiquad(b.type, b.freq, b.gain, b.q, fs);
    for (let i = 0; i < freqs.length; i++) out[i] += magnitudeDb(bq, freqs[i], fs);
  }
  return out;
}

export interface AutoEqResult {
  bands: Band[];
  pregain: number;
  freqs: number[];
  /** Đo thô (chưa làm mượt, đã căn mức), đo đã làm mượt, mục tiêu, đường EQ, kết quả sau EQ. */
  raw: number[];
  measured: number[];
  eq: number[];
  target: number[];
  result: number[];
  /** Sai lệch RMS trước / sau (dB, 20 Hz–10 kHz). */
  errorBefore: number;
  errorAfter: number;
}

const DEFAULT_LIMITS: AutoEqLimits = { freq: { min: 20, max: 20000 }, gain: { min: -12, max: 12 }, q: { min: 0.1, max: 10 } };

const weight = (f: number) => (f < 20 ? 0 : f <= 10000 ? 1 : f <= 16000 ? 0.25 : 0);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function rms(freqs: number[], a: number[], b: number[]): number {
  let s = 0;
  let n = 0;
  for (let i = 0; i < freqs.length; i++) {
    if (freqs[i] < 20 || freqs[i] > 10000) continue;
    s += (a[i] - b[i]) ** 2;
    n++;
  }
  return n ? Math.sqrt(s / n) : 0;
}

export function autoEq(measurement: FrPoint[], target: TargetId | FrPoint[], tOpt: TargetOptions = {}, opt: AutoEqOptions = {}): AutoEqResult {
  const nBands = opt.bands ?? 5;
  const maxBoost = opt.maxBoost ?? 6;
  const lim = opt.limits ?? DEFAULT_LIMITS;
  const fs = opt.fs ?? FS;
  const freqs = logFreqs(240, 20, 20000);
  const tgt = targetCurve(target, freqs, tOpt);
  const rawI = interpolate(measurement, freqs);
  const sm = opt.smoothing ?? 1 / 6;
  const trans = opt.transition ?? [6000, 8000];
  const normal = smooth(freqs, rawI, sm);
  const treble = opt.trebleSmoothing && opt.trebleSmoothing !== sm ? smooth(freqs, rawI, opt.trebleSmoothing) : normal;
  let meas = normal.map((v, i) => {
    const k = trebleBlend(freqs[i], trans);
    return v * (1 - k) + treble[i] * k;
  });

  // Căn mức đo với mục tiêu ở vùng 300 Hz – 3 kHz.
  let off = 0;
  let cnt = 0;
  freqs.forEach((f, i) => {
    if (f >= 300 && f <= 3000) {
      off += tgt[i] - meas[i];
      cnt++;
    }
  });
  off = cnt ? off / cnt : 0;
  meas = meas.map((v) => v + off);
  const raw = rawI.map((v) => v + off);

  const mult = opt.trebleGainMult ?? 1;
  let corr = freqs.map((f, i) => {
    const c = tgt[i] - meas[i];
    const k = trebleBlend(f, trans);
    return c * (1 - k + k * mult);
  });
  corr = limitSlope(freqs, corr, opt.maxSlope ?? Infinity).map((c) => clamp(c, lim.gain.min, maxBoost));
  const w = freqs.map(weight);

  const filters: Band[] = [];
  const resp: number[][] = [];
  const respOf = (b: Band) => {
    const bq = designBiquad(b.type, b.freq, b.gain, b.q, fs);
    return freqs.map((f) => magnitudeDb(bq, f, fs));
  };
  const total = () => freqs.map((_, i) => resp.reduce((s, r) => s + r[i], 0));

  // 1) Đặt filter tham lam vào chỗ lệch lớn nhất.
  for (let k = 0; k < nBands; k++) {
    const sum = total();
    const resid = corr.map((c, i) => c - sum[i]);
    let idx = -1;
    let best = 0;
    for (let i = 0; i < freqs.length; i++) {
      // Không đặt chồng lên filter đã có (cách ít nhất 1/2 octave) — tránh các filter triệt tiêu nhau.
      if (filters.some((b) => Math.abs(Math.log2(freqs[i] / b.freq)) < 0.5)) continue;
      const v = Math.abs(resid[i]) * w[i];
      if (v > best) {
        best = v;
        idx = i;
      }
    }
    if (idx < 0 || best < 0.5) break;
    const f0 = freqs[idx];
    const g = clamp(resid[idx], lim.gain.min, Math.min(lim.gain.max, maxBoost));
    let type: FilterType = 'PK';
    let freq = f0;
    let q = 1;
    const hasLS = filters.some((b) => b.type === 'LS');
    const hasHS = filters.some((b) => b.type === 'HS');
    if (f0 < 130 && !hasLS) {
      type = 'LS';
      freq = clamp(f0 * 1.5, 40, 200);
      q = 0.71;
    } else if (f0 > 9000 && !hasHS) {
      type = 'HS';
      freq = clamp(f0 / 1.5, 5000, 12000);
      q = 0.71;
    } else {
      // Q từ độ rộng nửa biên độ.
      let l = idx;
      let r = idx;
      while (l > 0 && Math.sign(resid[l]) === Math.sign(g) && Math.abs(resid[l]) > Math.abs(g) / 2) l--;
      while (r < freqs.length - 1 && Math.sign(resid[r]) === Math.sign(g) && Math.abs(resid[r]) > Math.abs(g) / 2) r++;
      const bw = Math.max(0.1, Math.log2(freqs[r] / freqs[l]));
      q = clamp(Math.sqrt(2 ** bw) / (2 ** bw - 1), 0.5, f0 > 7000 ? 2.5 : 5);
    }
    const b: Band = { type, freq, gain: g, q, enabled: true };
    filters.push(b);
    resp.push(respOf(b));
  }

  // 2) Tinh chỉnh từng tham số (coordinate descent).
  const loss = () => {
    const sum = total();
    let s = 0;
    let n = 0;
    for (let i = 0; i < freqs.length; i++) {
      const e = corr[i] - sum[i];
      s += w[i] * e * e;
      n += w[i];
      // Phạt khi tổng tăng vượt maxBoost.
      if (sum[i] > maxBoost) s += 4 * (sum[i] - maxBoost) ** 2;
    }
    let pen = 0;
    for (let a = 0; a < filters.length; a++)
      for (let b = a + 1; b < filters.length; b++) {
        const d = Math.abs(Math.log2(filters[a].freq / filters[b].freq));
        if (d < 0.5) pen += 4 * (0.5 - d);
        // Hai filter ngược dấu sát nhau (một tăng, một giảm) = triệt tiêu nhau, phí headroom.
        if (d < 1 && Math.sign(filters[a].gain) !== Math.sign(filters[b].gain))
          pen += 0.15 * (1 - d) * Math.min(Math.abs(filters[a].gain), Math.abs(filters[b].gain));
      }
    return s / Math.max(1, n) + pen;
  };
  let cur = loss();
  let step = 1;
  for (let iter = 0; iter < 40 && filters.length; iter++) {
    let improved = false;
    for (let k = 0; k < filters.length; k++) {
      const b = filters[k];
      const trials: Partial<Band>[] = [
        { freq: b.freq * 2 ** (step / 12) },
        { freq: b.freq * 2 ** (-step / 12) },
        { gain: b.gain + 0.5 * step },
        { gain: b.gain - 0.5 * step },
        { q: b.q * (1 + 0.15 * step) },
        { q: b.q / (1 + 0.15 * step) },
      ];
      for (const tr of trials) {
        const nb: Band = { ...filters[k], ...tr };
        nb.freq = clamp(nb.freq, Math.max(20, lim.freq.min), Math.min(20000, lim.freq.max));
        // Mỗi filter không tăng quá maxBoost; vùng treble không dùng filter quá hẹp (đỉnh hẹp ở đó thường do vị trí đo).
        nb.gain = clamp(nb.gain, lim.gain.min, Math.min(lim.gain.max, maxBoost));
        nb.q = clamp(nb.q, Math.max(0.3, lim.q.min), Math.min(nb.freq > 7000 ? 2.5 : 5, lim.q.max));
        const old = resp[k];
        const oldB = filters[k];
        resp[k] = respOf(nb);
        filters[k] = nb;
        const l = loss();
        if (l < cur - 1e-6) {
          cur = l;
          improved = true;
        } else {
          resp[k] = old;
          filters[k] = oldB;
        }
      }
    }
    if (!improved) {
      step /= 2;
      if (step < 0.1) break;
    }
  }

  // 3) Làm tròn theo bước của thiết bị, đủ số band.
  const bands: Band[] = filters
    .map((b) => ({ ...b, freq: Math.round(b.freq), gain: Math.round(b.gain * 10) / 10, q: Math.round(b.q * 100) / 100 }))
    .sort((a, b) => a.freq - b.freq);
  const fill = [100, 300, 1000, 3000, 10000];
  while (bands.length < nBands) bands.push({ type: 'PK', freq: fill[bands.length] ?? 1000, gain: 0, q: 0.71, enabled: true });

  const eqResp = bandsResponse(bands, freqs, fs);
  const result = meas.map((v, i) => v + eqResp[i]);
  const pregain = Math.floor(-Math.max(0, peakGain(bands, fs)) * 10 + 1e-6) / 10;
  return {
    bands,
    pregain,
    freqs,
    raw,
    measured: meas,
    eq: eqResp,
    target: tgt,
    result,
    errorBefore: rms(freqs, meas, tgt),
    errorAfter: rms(freqs, result, tgt),
  };
}
