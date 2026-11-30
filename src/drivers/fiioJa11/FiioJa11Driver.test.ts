import { describe, expect, it } from 'vitest';
import { HidError, type HidDeviceDescriptor, type HidTransport, type InputListener } from '../../transport/HidTransport';
import { FiioJa11Driver } from './FiioJa11Driver';
import { CMD } from './frame';

/** Transport giả: trả lời GET theo bảng reply có sẵn, ghi lại mọi report đã gửi. */
class FakeTransport implements HidTransport {
  descriptor: HidDeviceDescriptor = {
    vendorId: 0x2972,
    productId: 0x0102,
    productName: 'JadeAudio JA11',
    outputReportIds: [2],
    inputReportIds: [2],
  };
  isOpen = false;
  sent: { reportId: number; data: number[] }[] = [];
  private listeners = new Set<InputListener>();
  constructor(private replies: Record<number, number[]>) {}

  async open() {
    this.isOpen = true;
  }
  async close() {
    this.isOpen = false;
  }
  async sendReport(reportId: number, data: Uint8Array) {
    this.sent.push({ reportId, data: [...data] });
    const reply = data[0] === 0xbb ? this.replies[data[4]] : undefined;
    if (reply) {
      const buf = new Uint8Array(20);
      buf.set(reply);
      setTimeout(() => this.listeners.forEach((l) => l(2, buf)), 1);
    }
  }
  receive(match?: (r: number, d: Uint8Array) => boolean, timeoutMs = 1000) {
    return new Promise<{ reportId: number; data: Uint8Array }>((resolve, reject) => {
      const off = this.onInput((r, d) => {
        if (match && !match(r, d)) return;
        clearTimeout(timer);
        off();
        resolve({ reportId: r, data: d });
      });
      const timer = setTimeout(() => {
        off();
        reject(new HidError('timeout', 'timeout'));
      }, timeoutMs);
    });
  }
  onInput(l: InputListener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  onTraffic() {
    return () => {};
  }
  onDisconnect() {
    return () => {};
  }
}

const JA11_REPLIES = {
  [CMD.FIRMWARE]: [0xbb, 0x0b, 0, 0, 0x0b, 0x02, 0x02, 0x14, 0xb6, 0xee],
  [CMD.SAMPLE_RATE]: [0xbb, 0x0b, 0, 0, 0x09, 0x01, 0x02, 0x00, 0xee],
};

describe('FiioJa11Driver (M1)', () => {
  it('đọc firmware và tần số mẫu', async () => {
    const t = new FakeTransport(JA11_REPLIES);
    const d = new FiioJa11Driver(t);
    await d.connect();
    const info = await d.getDeviceInfo();
    expect(info.firmwareVersion).toBe('2.20');
    expect(info.sampleRate).toBe('48 kHz');
    expect(info.firmwareFamily).toBe('fiio-ja11');
  });

  it('kết nối + đọc thông tin KHÔNG gửi lệnh ghi nào (không đụng âm lượng)', async () => {
    const t = new FakeTransport(JA11_REPLIES);
    const d = new FiioJa11Driver(t);
    await d.connect();
    await d.getDeviceInfo();
    expect(t.sent.length).toBeGreaterThan(0);
    expect(t.sent.every((s) => s.data[0] === 0xbb && s.data[1] === 0x0b)).toBe(true);
    expect(t.sent.every((s) => s.reportId === 2)).toBe(true);
  });

  it('báo lỗi rõ ràng khi thiết bị không trả lời lệnh nào', async () => {
    const t = new FakeTransport({});
    const d = new FiioJa11Driver(t);
    await d.connect();
    await expect(d.getDeviceInfo()).rejects.toMatchObject({ code: 'protocol' });
  }, 10000);

  it('mặc định khoá ghi; lệnh ghi bị chặn trước khi tới transport', async () => {
    const t = new FakeTransport(JA11_REPLIES);
    const d = new FiioJa11Driver(t);
    await d.connect();
    expect(d.writeLocked).toBe(true);
    const set = (d as unknown as { set(c: number, data: number[]): Promise<void> }).set.bind(d);
    await expect(set(CMD.PRESET, [3])).rejects.toMatchObject({ code: 'blocked' });
    expect(t.sent.length).toBe(0);
    d.setWriteLocked(false);
    await set(CMD.PRESET, [3]);
    expect(t.sent.at(-1)?.data).toEqual([0xaa, 0x0a, 0, 0, 0x16, 1, 3, 0, 0xee]);
  });
});
