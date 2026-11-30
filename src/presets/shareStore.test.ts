import { describe, expect, it } from 'vitest';
import { decodeShare, encodeShare, parseShareCode, readShareFromHash, shareUrl, toShareCode } from './share';
import { KvPresetStore, type KeyValueStore } from './store';
import { sanitizePreset } from './model';
import { History } from '../util/history';

const eq = {
  name: 'Tai nghe của tôi — ấm',
  pregain: -5.5,
  bands: [
    { type: 'LS' as const, freq: 105, gain: 5.5, q: 0.7, enabled: true },
    { type: 'PK' as const, freq: 2800, gain: -3, q: 2.4, enabled: true },
    { type: 'HS' as const, freq: 10000, gain: -2.5, q: 0.71, enabled: false },
    { type: 'HP' as const, freq: 25, gain: 0, q: 0.71, enabled: true },
    { type: 'PK' as const, freq: 1000, gain: 0, q: 1, enabled: true },
  ],
};

describe('chia sẻ qua link', () => {
  it('mã hoá / giải mã khứ hồi, giữ tiếng Việt có dấu', () => {
    expect(decodeShare(encodeShare(eq))).toEqual(eq);
  });

  it('link chỉ chứa ký tự an toàn URL và nằm trong phần #', () => {
    const url = shareUrl('https://example.test/app/?x=1#old', eq);
    expect(url.startsWith('https://example.test/app/?x=1#eq=v1.')).toBe(true);
    expect(/^[A-Za-z0-9._\-]+$/.test(url.split('#eq=')[1])).toBe(true);
    expect(url.length).toBeLessThan(600);
    expect(readShareFromHash('#' + url.split('#')[1])).toEqual(eq);
  });

  it('không có #eq → null; link hỏng → lỗi rõ ràng', () => {
    expect(readShareFromHash('')).toBeNull();
    expect(readShareFromHash('#foo=1')).toBeNull();
    expect(() => decodeShare('v1.@@@')).toThrow(/hỏng/);
    expect(() => decodeShare('v9.abc')).toThrow(/phiên bản/);
  });

  it('giá trị ngoài giới hạn bị kẹp', () => {
    const bad = encodeShare({ name: 'x', pregain: 10, bands: [{ type: 'PK', freq: 1, gain: 99, q: 0, enabled: true }] });
    const d = decodeShare(bad);
    expect(d.pregain).toBe(0);
    expect(d.bands[0]).toMatchObject({ freq: 20, gain: 12, q: 0.1 });
    expect(d.bands).toHaveLength(5);
  });
});

class MemKv implements KeyValueStore {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

describe('mã chia sẻ (copy/paste)', () => {
  it('chép rồi dán lại được, kể cả khi bị xuống dòng / khoảng trắng', () => {
    const code = toShareCode(eq);
    expect(code.startsWith('eleventune:v1.')).toBe(true);
    expect(parseShareCode(code)).toEqual(eq);
    expect(parseShareCode(`  ${code.slice(0, 30)}
${code.slice(30)}  `)).toEqual(eq);
    expect(parseShareCode(code.slice('eleventune:'.length))).toEqual(eq);
    expect(parseShareCode(shareUrl('http://x/', eq))).toEqual(eq);
  });

  it('mã chia sẻ mang theo mô tả (nếu có)', () => {
    const withDesc = { ...eq, description: 'Cho HD600 — ấm hơn' };
    expect(parseShareCode(toShareCode(withDesc))).toEqual(withDesc);
    expect(parseShareCode(toShareCode(eq))).not.toHaveProperty('description');
  });

  it('văn bản AutoEQ không bị nhận nhầm là mã', () => {
    expect(parseShareCode('# Tai nghe — ElevenTune\nPreamp: -3 dB\nFilter 1: ON PK Fc 100 Hz Gain 2 dB Q 1')).toBeNull();
  });

  it('mã hỏng → lỗi rõ ràng', () => {
    expect(() => parseShareCode('eleventune:v1.###')).toThrow(/hỏng/);
  });
});

describe('kho preset (localStorage)', () => {
  it('thêm, sửa, xoá', async () => {
    const s = new KvPresetStore(new MemKv());
    const p = sanitizePreset({ name: 'A', bands: [] })!;
    await s.put(p);
    await s.put({ ...p, name: 'A2' });
    expect((await s.list()).map((x) => x.name)).toEqual(['A2']);
    await s.remove(p.id);
    expect(await s.list()).toEqual([]);
  });

  it('dữ liệu hỏng → danh sách rỗng, không ném lỗi', async () => {
    const kv = new MemKv();
    kv.setItem('eleventune.presets', '{bad');
    expect(await new KvPresetStore(kv).list()).toEqual([]);
  });

  it('bộ nhớ đầy → lỗi rõ ràng', async () => {
    const kv: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    await expect(new KvPresetStore(kv).put(sanitizePreset({ name: 'A', bands: [] })!)).rejects.toThrow(/Không lưu được preset/);
  });
});

describe('History (undo/redo)', () => {
  it('undo / redo / bỏ nhánh redo khi có thay đổi mới', () => {
    const h = new History<number>();
    h.reset(0);
    h.push(1);
    h.push(2);
    expect(h.undo()).toBe(1);
    expect(h.undo()).toBe(0);
    expect(h.undo()).toBeNull();
    expect(h.redo()).toBe(1);
    h.push(5);
    expect(h.canRedo).toBe(false);
    expect(h.undo()).toBe(1);
  });

  it('bỏ qua trạng thái trùng và giới hạn số bước', () => {
    const h = new History<number>(3);
    h.reset(0);
    expect(h.push(0)).toBe(false);
    h.push(1);
    h.push(2);
    h.push(3);
    expect(h.undo()).toBe(2);
    expect(h.undo()).toBe(1);
    expect(h.undo()).toBeNull();
  });
});
