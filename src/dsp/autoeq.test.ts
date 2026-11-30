import { describe, expect, it } from 'vitest';
import { autoEq, interpolate, parseFrCsv, targetCurve, type FrPoint } from './autoeq';
import { logFreqs, totalResponse } from './response';

/** Đáp tần giả: mục tiêu IEM trừ đi một "lỗi" đã biết (thiếu bass, dư 6 kHz). */
function fakeMeasurement(): FrPoint[] {
  const f = logFreqs(400, 20, 20000);
  const tgt = targetCurve('iem', f);
  const flaw = totalResponse(
    [
      { type: 'LS', freq: 120, gain: -5, q: 0.71, enabled: true },
      { type: 'PK', freq: 6000, gain: 6, q: 3, enabled: true },
    ],
    192000,
    f,
  );
  return f.map((x, i) => ({ f: x, db: tgt[i] + flaw[i] + 80 }));
}

describe('AutoEQ', () => {
  it('đọc CSV nhiều định dạng, bỏ tiêu đề', () => {
    const text = 'frequency,raw\n20,90\n' + Array.from({ length: 14 }, (_, i) => `${100 * 2 ** (i / 2)};${80 + i % 3}`).join('\n') + '\n20000\t70';
    const pts = parseFrCsv(text);
    expect(pts[0]).toEqual({ f: 20, db: 90 });
    expect(pts.at(-1)).toEqual({ f: 20000, db: 70 });
  });

  it('báo lỗi khi file không phải đáp tần', () => {
    expect(() => parseFrCsv('hello\nworld')).toThrow();
  });

  it('nội suy theo log tần số', () => {
    const v = interpolate([{ f: 100, db: 0 }, { f: 400, db: 12 }], [100, 200, 400, 1000]);
    expect(v[1]).toBeCloseTo(6, 6);
    expect(v[3]).toBe(12);
  });

  it('sửa được lỗi đã biết: sai lệch giảm mạnh, 5 band, không cắt', () => {
    const r = autoEq(fakeMeasurement(), 'iem');
    expect(r.bands).toHaveLength(5);
    expect(r.errorAfter).toBeLessThan(r.errorBefore * 0.4);
    expect(r.pregain).toBeLessThanOrEqual(0);
    // Có một band cắt quanh 6 kHz.
    expect(r.bands.some((b) => b.gain < -2 && b.freq > 4000 && b.freq < 9000)).toBe(true);
    for (const b of r.bands) {
      expect(b.gain).toBeGreaterThanOrEqual(-12);
      expect(b.gain).toBeLessThanOrEqual(12);
    }
  });

  it('đã khớp mục tiêu → gần như phẳng', () => {
    const f = logFreqs(300, 20, 20000);
    const tgt = targetCurve('overear', f);
    const r = autoEq(f.map((x, i) => ({ f: x, db: tgt[i] })), 'overear');
    expect(r.errorAfter).toBeLessThan(0.6);
  });
});

describe('AutoEQ: thông số nâng cao', () => {
  it('giới hạn độ dốc', async () => {
    const { limitSlope } = await import('./autoeq');
    const f = [100, 200, 400, 800];
    const out = limitSlope(f, [0, 20, 0, 0], 6);
    expect(out[1]).toBeCloseTo(6);
    expect(limitSlope(f, [0, 20, 0, 0], Infinity)).toEqual([0, 20, 0, 0]);
  });

  it('tilt và shelf bass/treble đổi đường mục tiêu', async () => {
    const { targetCurve } = await import('./autoeq');
    const f = [125, 1000, 8000];
    const flat = targetCurve('flat', f);
    const tilted = targetCurve('flat', f, { tilt: 1 });
    expect(tilted[2] - flat[2]).toBeCloseTo(3);
    expect(tilted[0] - flat[0]).toBeCloseTo(-3);
    const bass = targetCurve('flat', [20, 10000], { bass: 6, bassFreq: 105 });
    expect(bass[0]).toBeGreaterThan(5);
    expect(Math.abs(bass[1])).toBeLessThan(0.2);
  });
});
