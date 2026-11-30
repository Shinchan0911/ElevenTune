/**
 * Tìm EQ theo sở thích bằng so sánh A/B (kiểu "sound personalization").
 * Mỗi lượt thử 1 thông số (bass / giọng / treble) ở hai mức v−s và v+s; người dùng chọn bản thích hơn
 * (hoặc "như nhau"). Bước thu hẹp dần qua các vòng: 4 → 2 → 1 dB. 3 thông số × 3 vòng = 9 lượt.
 */
import type { Band } from '../drivers/types';

export type Param = 'bass' | 'mid' | 'treble';
export const PARAMS: Param[] = ['bass', 'mid', 'treble'];
export const STEPS = [4, 2, 1];
const RANGE: Record<Param, [number, number]> = { bass: [-6, 9], mid: [-6, 6], treble: [-8, 6] };

export type Values = Record<Param, number>;

export interface Trial {
  round: number;
  param: Param;
  step: number;
  /** Giá trị của thông số đang thử ở bản A và B (đã đảo ngẫu nhiên vị trí để tránh thiên vị). */
  a: number;
  b: number;
}

export interface TunerState {
  values: Values;
  index: number;
  /** Lịch sử lựa chọn ('A' | 'B' | '='). */
  picks: ('A' | 'B' | '=')[];
  /** Thứ tự đảo vị trí cho từng lượt (true = A là mức thấp). */
  order: boolean[];
}

export const TOTAL = PARAMS.length * STEPS.length;

export function startTuner(rand: () => number = Math.random): TunerState {
  return { values: { bass: 0, mid: 0, treble: 0 }, index: 0, picks: [], order: Array.from({ length: TOTAL }, () => rand() < 0.5) };
}

const clamp = (p: Param, v: number) => Math.min(RANGE[p][1], Math.max(RANGE[p][0], v));

export function currentTrial(s: TunerState): Trial | null {
  if (s.index >= TOTAL) return null;
  const round = Math.floor(s.index / PARAMS.length);
  const param = PARAMS[s.index % PARAMS.length];
  const step = STEPS[round];
  const v = s.values[param];
  const lo = clamp(param, v - step);
  const hi = clamp(param, v + step);
  return s.order[s.index] ? { round, param, step, a: lo, b: hi } : { round, param, step, a: hi, b: lo };
}

export function pick(s: TunerState, choice: 'A' | 'B' | '='): TunerState {
  const tr = currentTrial(s);
  if (!tr) return s;
  const values = { ...s.values };
  if (choice === 'A') values[tr.param] = tr.a;
  else if (choice === 'B') values[tr.param] = tr.b;
  return { ...s, values, index: s.index + 1, picks: [...s.picks, choice] };
}

export function undoPick(s: TunerState, history: TunerState[]): TunerState {
  return history.length ? history[history.length - 1] : s;
}

/** EQ 5 band từ các giá trị (tần số thực). */
export function bandsFor(v: Values): Band[] {
  return [
    { type: 'LS', freq: 105, gain: v.bass, q: 0.71, enabled: true },
    { type: 'PK', freq: 300, gain: 0, q: 0.71, enabled: true },
    { type: 'PK', freq: 2500, gain: v.mid, q: 1, enabled: true },
    { type: 'PK', freq: 6000, gain: 0, q: 0.71, enabled: true },
    { type: 'HS', freq: 8000, gain: v.treble, q: 0.71, enabled: true },
  ];
}

/** Giá trị cho bản A hoặc B của lượt hiện tại. */
export function valuesFor(s: TunerState, side: 'A' | 'B'): Values {
  const tr = currentTrial(s);
  if (!tr) return s.values;
  return { ...s.values, [tr.param]: side === 'A' ? tr.a : tr.b };
}
