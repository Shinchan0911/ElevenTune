import { describe, expect, it } from 'vitest';
import { designBiquad, magnitudeDb } from './biquad';
import { autoPregain, bandActive, logFreqs, peakGain, totalResponse } from './response';
import type { Band } from '../drivers/types';

const FS = 192000;
const at = (type: Band['type'], f0: number, g: number, q: number, f: number, fs = FS) => magnitudeDb(designBiquad(type, f0, g, q, fs), f, fs);
const band = (p: Partial<Band> = {}): Band => ({ type: 'PK', freq: 1000, gain: 0, q: 1, enabled: true, ...p });

describe('biquad RBJ', () => {
  it('Peak: đúng gain tại tần số trung tâm, ~0 dB ở xa', () => {
    expect(at('PK', 1000, 6, 1, 1000)).toBeCloseTo(6, 6);
    expect(at('PK', 1000, -12, 4, 1000)).toBeCloseTo(-12, 6);
    expect(Math.abs(at('PK', 1000, 6, 1, 20))).toBeLessThan(0.05);
    expect(Math.abs(at('PK', 1000, 6, 1, 20000))).toBeLessThan(0.1);
  });

  it('Peak gain 0 → phẳng', () => {
    for (const f of [20, 1000, 20000]) expect(at('PK', 1000, 0, 1, f)).toBeCloseTo(0, 9);
  });

  it('Low shelf: = gain ở tần số thấp, ≈ gain/2 tại f0, ~0 ở cao', () => {
    expect(at('LS', 200, 6, 0.707, 10)).toBeCloseTo(6, 1);
    expect(at('LS', 200, 6, 0.707, 200)).toBeCloseTo(3, 1);
    expect(Math.abs(at('LS', 200, 6, 0.707, 20000))).toBeLessThan(0.05);
  });

  it('High shelf: = gain ở tần số cao, ~0 ở thấp', () => {
    expect(at('HS', 2000, -6, 0.707, 40000)).toBeCloseTo(-6, 1);
    expect(at('HS', 2000, -6, 0.707, 2000)).toBeCloseTo(-3, 1);
    expect(Math.abs(at('HS', 2000, -6, 0.707, 20))).toBeLessThan(0.05);
  });

  it('Low/High pass Butterworth (Q 0,707): −3 dB tại f0', () => {
    expect(at('LP', 1000, 0, Math.SQRT1_2, 1000)).toBeCloseTo(-3.01, 1);
    expect(at('HP', 1000, 0, Math.SQRT1_2, 1000)).toBeCloseTo(-3.01, 1);
    expect(at('LP', 1000, 0, Math.SQRT1_2, 20)).toBeCloseTo(0, 2);
    expect(at('HP', 1000, 0, Math.SQRT1_2, 20)).toBeLessThan(-60);
  });

  it('tần số trên Nyquist không làm hỏng phép tính', () => {
    expect(Number.isFinite(at('PK', 30000, 6, 1, 1000, 48000))).toBe(true);
  });
});

describe('đáp tần tổng', () => {
  it('logFreqs: đầu 20 Hz, cuối 20 kHz, tăng dần', () => {
    const f = logFreqs(100);
    expect(f[0]).toBeCloseTo(20, 6);
    expect(f[99]).toBeCloseTo(20000, 3);
    expect(f.every((v, i) => i === 0 || v > f[i - 1])).toBe(true);
  });

  it('band tắt và band 0 dB không ảnh hưởng; LP/HP luôn có hiệu lực', () => {
    expect(bandActive(band({ gain: 6, enabled: false }))).toBe(false);
    expect(bandActive(band({ gain: 0 }))).toBe(false);
    expect(bandActive(band({ type: 'HP', gain: 0 }))).toBe(true);
  });

  it('cộng dB của các band', () => {
    const bands = [band({ freq: 100, gain: 3 }), band({ freq: 100, gain: 2 })];
    const [r] = totalResponse(bands, FS, [100]);
    expect(r).toBeCloseTo(5, 6);
  });

  it('peakGain bắt được đỉnh hẹp', () => {
    expect(peakGain([band({ freq: 4321, gain: 7, q: 10 })], FS)).toBeCloseTo(7, 2);
    expect(peakGain([band({ freq: 1000, gain: -6 })], FS)).toBeCloseTo(0, 1);
  });
});

describe('auto-pregain', () => {
  it('hạ pregain khi đỉnh + pregain > 0 dB', () => {
    expect(autoPregain(0, [band({ gain: 6 })], FS, -24, 0)).toBe(-6);
    expect(autoPregain(-2, [band({ gain: 6 })], FS, -24, 0)).toBe(-6);
  });

  it('KHÔNG bao giờ tăng pregain', () => {
    expect(autoPregain(-12, [band({ gain: 3 })], FS, -24, 0)).toBe(-12);
    expect(autoPregain(-10, [band({ gain: 0 })], FS, -24, 0)).toBe(-10);
  });

  it('làm tròn xuống 0,1 dB và kẹp dưới', () => {
    const v = autoPregain(0, [band({ gain: 6.04 })], FS, -24, 0);
    expect(v).toBeLessThanOrEqual(-6.04);
    expect(Math.round(v * 10)).toBe(v * 10);
    expect(autoPregain(0, [band({ freq: 100, gain: 12 }), band({ freq: 100, gain: 12 }), band({ freq: 100, gain: 12 })], FS, -24, 0)).toBe(-24);
  });
});
