import { describe, expect, it } from 'vitest';
import { detectAndParse, nameFromFile, parseApo, parseJsonPresets, toApo, toJson } from './formats';
import { normalizeBands, sanitizePreset, type Preset } from './model';
import { fitBands } from '../dsp/reduce';
import { logFreqs, totalResponse } from '../dsp/response';
import type { Band } from '../drivers/types';

const FS = 192000;
const LIM = { freq: { min: 20, max: 20000 }, gain: { min: -12, max: 12, step: 0.1 }, q: { min: 0.1, max: 10, step: 0.01 } };

// Mẫu theo đúng cú pháp AutoEQ ParametricEQ.txt (số liệu minh hoạ).
const AUTOEQ_10 = `Preamp: -6.4 dB
Filter 1: ON LSC Fc 105 Hz Gain 5.5 dB Q 0.70
Filter 2: ON PK Fc 160 Hz Gain -2.1 dB Q 0.55
Filter 3: ON PK Fc 1250 Hz Gain 1.8 dB Q 1.20
Filter 4: ON PK Fc 2800 Hz Gain -3.0 dB Q 2.40
Filter 5: ON PK Fc 3900 Hz Gain 2.6 dB Q 3.10
Filter 6: ON PK Fc 5400 Hz Gain -4.2 dB Q 4.00
Filter 7: ON PK Fc 6700 Hz Gain 1.5 dB Q 5.00
Filter 8: ON PK Fc 8300 Hz Gain -2.0 dB Q 3.00
Filter 9: ON PK Fc 11000 Hz Gain 1.2 dB Q 2.00
Filter 10: ON HSC Fc 10000 Hz Gain -2.5 dB Q 0.70
`;

describe('AutoEQ / Equalizer APO', () => {
  it('đọc preamp và 10 filter', () => {
    const eq = parseApo(AUTOEQ_10);
    expect(eq.pregain).toBe(-6.4);
    expect(eq.bands).toHaveLength(10);
    expect(eq.bands[0]).toEqual({ type: 'LS', freq: 105, gain: 5.5, q: 0.7, enabled: true });
    expect(eq.bands[9].type).toBe('HS');
    expect(eq.warnings).toEqual([]);
  });

  it('bỏ OFF, cảnh báo loại lạ, shelf không có Q, preamp dương', () => {
    const eq = parseApo(`Preamp: 2 dB
Filter 1: OFF PK Fc 100 Hz Gain 3 dB Q 1
Filter 2: ON NO Fc 100 Hz
Filter 3: ON LS 12dB Fc 80 Hz Gain 4 dB
Filter: ON PK Fc 1000 Hz Gain 20 dB Q 1`);
    expect(eq.bands).toHaveLength(2);
    expect(eq.bands[0]).toMatchObject({ type: 'LS', q: 0.71 });
    expect(eq.pregain).toBe(0);
    expect(eq.warnings.length).toBe(4);
  });

  it('báo lỗi khi không phải file APO', () => {
    expect(() => parseApo('hello world')).toThrow(/Filter/);
  });

  it('xuất rồi đọc lại giữ nguyên', () => {
    const bands: Band[] = [
      { type: 'LS', freq: 100, gain: 4, q: 0.7, enabled: true },
      { type: 'PK', freq: 1000, gain: -2.5, q: 1.4, enabled: true },
      { type: 'HS', freq: 8000, gain: 3, q: 0.71, enabled: true },
      { type: 'HP', freq: 25, gain: 0, q: 0.71, enabled: true },
      { type: 'PK', freq: 5000, gain: 6, q: 2, enabled: false },
    ];
    const txt = toApo('Thử', -4, bands);
    expect(txt).toContain('Preamp: -4.0 dB');
    expect(txt).toContain('Filter 1: ON LSC Fc 100 Hz Gain 4.0 dB Q 0.70');
    expect(txt).toContain('Filter 5: OFF PK');
    const back = parseApo(txt);
    expect(back.pregain).toBe(-4);
    expect(back.bands).toEqual(bands.slice(0, 4));
  });

  it('tên từ file AutoEQ', () => {
    expect(nameFromFile('Sennheiser HD 600 ParametricEQ.txt')).toBe('Sennheiser HD 600');
    expect(nameFromFile('.txt')).toBe('Preset nhập');
  });
});

describe('JSON', () => {
  const p = sanitizePreset({ name: 'A', description: 'Cho IEM, bass nhẹ', pregain: -3, bands: [{ type: 'PK', freq: 1000, gain: 2, q: 1 }] })!;

  it('1 preset và thư viện khứ hồi; id mới khi nhập', () => {
    const one = parseJsonPresets(toJson([p]));
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ name: 'A', description: 'Cho IEM, bass nhẹ', pregain: -3 });
    expect(one[0].bands).toHaveLength(5);
    expect(one[0].id).not.toBe(p.id);
    const lib = parseJsonPresets(toJson([p, { ...p, name: 'B' } as Preset]));
    expect(lib.map((x) => x.name)).toEqual(['A', 'B']);
  });

  it('nhận dạng tự động', () => {
    expect(detectAndParse(toJson([p])).kind).toBe('json');
    expect(detectAndParse(AUTOEQ_10).kind).toBe('apo');
    expect(() => detectAndParse('{"x":1}')).toThrow(/format/);
  });

  it('preset cũ có tags → chuyển thành mô tả; mô tả dài bị cắt', () => {
    expect(sanitizePreset({ name: 'A', tags: ['IEM', ' bass '], bands: [] })!.description).toBe('IEM, bass');
    expect(sanitizePreset({ name: 'A', bands: [] })!.description).toBe('');
    expect(sanitizePreset({ name: 'A', description: 'x'.repeat(900), bands: [] })!.description).toHaveLength(500);
  });

  it('sanitize kẹp giá trị và chuẩn hoá 5 band', () => {
    const s = sanitizePreset({ name: '  ', pregain: 5, bands: [{ type: 'XX', freq: 5, gain: 99, q: 0 }] })!;
    expect(s.name).toBe('Preset');
    expect(s.pregain).toBe(0);
    expect(s.bands[0]).toMatchObject({ type: 'PK', freq: 20, gain: 12, q: 0.1 });
    expect(normalizeBands(new Array(8).fill({}))).toHaveLength(5);
  });
});

describe('gom band (fitBands)', () => {
  it('≤ 5 band: giữ nguyên, thêm band phẳng, sai số 0', () => {
    const r = fitBands([{ type: 'PK', freq: 1000, gain: 3, q: 1, enabled: true }], 5, LIM, FS);
    expect(r.reduced).toBe(false);
    expect(r.bands).toHaveLength(5);
    expect(r.rmsDb).toBeLessThan(1e-9);
  });

  it('10 band AutoEQ → 5 band, sai số nhỏ hơn cách "cắt bớt" và trong giới hạn', () => {
    const src = parseApo(AUTOEQ_10).bands;
    const r = fitBands(src, 5, LIM, FS);
    expect(r.reduced).toBe(true);
    expect(r.originalCount).toBe(10);
    expect(r.bands).toHaveLength(5);
    for (const b of r.bands) {
      expect(b.gain).toBeGreaterThanOrEqual(-12);
      expect(b.gain).toBeLessThanOrEqual(12);
      expect(b.q).toBeGreaterThanOrEqual(0.1);
      expect(b.freq).toBeGreaterThanOrEqual(20);
    }
    // So với cắt lấy 5 band đầu
    const grid = logFreqs(96);
    const target = totalResponse(src, FS, grid);
    const naive = totalResponse(src.slice(0, 5), FS, grid);
    const naiveRms = Math.sqrt(naive.reduce((s, v, i) => s + (v - target[i]) ** 2, 0) / grid.length);
    expect(r.rmsDb).toBeLessThan(naiveRms);
    expect(r.rmsDb).toBeLessThan(1.5);
  });

  it('gain vượt ±12 bị kẹp', () => {
    const r = fitBands([{ type: 'PK', freq: 100, gain: 20, q: 1, enabled: true }], 5, LIM, FS);
    expect(r.bands[0].gain).toBe(12);
  });
});
