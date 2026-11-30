import { describe, expect, it } from 'vitest';
import { clampFactor, defaultSettings, DeviceSettingsStore, parseSettings, type KeyValueStore } from './deviceSettings';

class MemStore implements KeyValueStore {
  m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

describe('cài đặt phần cứng (một bộ chung)', () => {
  it('mặc định: hệ số 1.0', () => {
    expect(defaultSettings()).toEqual({ freqFactor: 1 });
  });

  it('chưa lưu gì → mặc định (không bắt buộc chọn)', () => {
    expect(new DeviceSettingsStore(new MemStore()).get().freqFactor).toBe(1);
  });

  it('kẹp hệ số vào 0.5–4.0', () => {
    expect(clampFactor(0.1)).toBe(0.5);
    expect(clampFactor(9)).toBe(4);
    expect(clampFactor(1.83)).toBe(1.83);
    expect(clampFactor(NaN)).toBe(1);
  });

  it('parseSettings chịu được dữ liệu hỏng', () => {
    expect(parseSettings(null)).toEqual(defaultSettings());
    expect(parseSettings({ freqFactor: 'x' }).freqFactor).toBe(1);
    expect(parseSettings({ freqFactor: 50 }).freqFactor).toBe(4);
  });

  it('lưu rồi đọc lại (dùng chung, không theo thiết bị)', () => {
    const mem = new MemStore();
    new DeviceSettingsStore(mem).set({ ...defaultSettings(), freqFactor: 2 });
    expect(new DeviceSettingsStore(mem).get().freqFactor).toBe(2);
  });

  it('storage hỏng JSON → mặc định, không ném lỗi', () => {
    const mem = new MemStore();
    mem.setItem('eleventune.settings', '{oops');
    expect(new DeviceSettingsStore(mem).get()).toEqual(defaultSettings());
  });

  it('không có storage → set báo lỗi rõ ràng', () => {
    expect(() => new DeviceSettingsStore(null).set(defaultSettings())).toThrow(/bộ nhớ cục bộ/);
  });
});
