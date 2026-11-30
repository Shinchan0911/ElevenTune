import { describe, expect, it } from 'vitest';
import { bandsFor, currentTrial, pick, startTuner, TOTAL, valuesFor } from './preference';

describe('tìm EQ theo sở thích (A/B)', () => {
  it('9 lượt, bước 4 → 2 → 1, xoay vòng bass/giọng/treble', () => {
    let s = startTuner(() => 0); // A luôn là mức thấp
    const seen: string[] = [];
    for (let i = 0; i < TOTAL; i++) {
      const tr = currentTrial(s)!;
      seen.push(`${tr.param}${tr.step}`);
      s = pick(s, '=');
    }
    expect(seen).toEqual(['bass4', 'mid4', 'treble4', 'bass2', 'mid2', 'treble2', 'bass1', 'mid1', 'treble1']);
    expect(currentTrial(s)).toBeNull();
  });

  it('luôn chọn bản nhiều bass hơn → bass tăng 4+2+1 = 7 dB', () => {
    let s = startTuner(() => 0.9); // A là mức cao
    for (let i = 0; i < TOTAL; i++) {
      const tr = currentTrial(s)!;
      s = pick(s, tr.param === 'bass' ? 'A' : '=');
    }
    expect(s.values).toEqual({ bass: 7, mid: 0, treble: 0 });
  });

  it('kẹp trong giới hạn; bản A/B chỉ khác thông số đang thử', () => {
    let s = startTuner(() => 0);
    s = { ...s, values: { bass: 8, mid: 0, treble: 0 } };
    const tr = currentTrial(s)!;
    expect(Math.max(tr.a, tr.b)).toBe(9);
    expect(valuesFor(s, 'A')).toEqual({ bass: 4, mid: 0, treble: 0 });
    expect(bandsFor({ bass: 3, mid: -2, treble: 1 }).map((b) => b.gain)).toEqual([3, 0, -2, 0, 1]);
  });
});
