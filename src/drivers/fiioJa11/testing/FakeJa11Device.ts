/**
 * JA11 giả lập ở mức BYTE cho unit test (không dùng trong app).
 * Trả lời GET/SET theo PROTOCOL_FIIO.md: bank 0–4, slot hiện tại, pregain, band, SAVE vào "flash".
 * Ghi lại mọi gói đã nhận để test kiểm tra đúng byte và đúng thứ tự.
 */
import { HidError, type HidDeviceDescriptor, type HidTransport, type InputListener } from '../../../transport/HidTransport';
import { crc8Maxim } from '../frame';

interface FakeBand {
  gain: number; // tenths
  freq: number;
  q: number; // hundredths
  type: number;
}
interface FakeBank {
  pregain: number; // tenths (thanh ghi)
  bands: FakeBand[];
}

const flat = (): FakeBand[] => [1000, 2000, 5000, 8000, 10000].map((freq) => ({ gain: 0, freq, q: 70, type: 0 }));

export class FakeJa11Device implements HidTransport {
  descriptor: HidDeviceDescriptor = {
    vendorId: 0x2972,
    productId: 0x0102,
    productName: 'JadeAudio JA11',
    outputReportIds: [2],
    inputReportIds: [2],
  };
  isOpen = false;
  /** Mọi gói nhận được (report 2), theo thứ tự. */
  sent: number[][] = [];
  slot = 4;
  banks: Record<number, FakeBank> = {
    0: { pregain: 120, bands: [{ gain: -19, freq: 40, q: 70, type: 0 }, ...flat().slice(1)] },
    1: { pregain: 120, bands: flat() },
    2: { pregain: 120, bands: flat() },
    3: { pregain: 0, bands: flat() },
    4: { pregain: 0, bands: flat() },
  };
  flash = { slot: 4, user: { pregain: 0, bands: flat() } as FakeBank };
  /** Cài đặt (Contour đọc trên JA11 thật: volume 60, mic 1, UAC 1). */
  volume = 60;
  mic = 1;
  uac = 1;
  /** Lỗi giả: lưu flash sai band 0. */
  corruptSave = false;
  private listeners = new Set<InputListener>();
  private disconnectListeners = new Set<() => void>();

  async open() {
    this.isOpen = true;
  }
  async close() {
    this.isOpen = false;
  }
  onInput(l: InputListener) {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }
  onTraffic() {
    return () => {};
  }
  onDisconnect(l: () => void) {
    this.disconnectListeners.add(l);
    return () => this.disconnectListeners.delete(l);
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

  /** Lệnh SET đã nhận, dạng [cmd, ...data]. */
  get sets(): number[][] {
    return this.sent.filter((p) => p[0] === 0xaa).map((p) => [p[4], ...p.slice(6, 6 + p[5])]);
  }

  private reply(cmd: number, data: number[]) {
    const body = [0, 0, cmd, data.length, ...data];
    const pkt = new Uint8Array(20);
    pkt.set([0xbb, 0x0b, ...body, crc8Maxim(body.slice(1)), 0xee]);
    setTimeout(() => this.listeners.forEach((l) => l(2, pkt)), 1);
  }

  async sendReport(reportId: number, data: Uint8Array) {
    if (!this.isOpen) throw new HidError('not-open', 'closed');
    if (reportId !== 2) throw new Error(`report lạ ${reportId}`);
    const p = [...data];
    this.sent.push(p);
    const cmd = p[4];
    const args = p.slice(6, 6 + p[5]);
    const bank = this.banks[this.slot];
    if (p[0] === 0xbb) {
      switch (cmd) {
        case 0x16:
          return this.reply(cmd, [this.slot]);
        case 0x18:
          return this.reply(cmd, [5]);
        case 0x17:
          return this.reply(cmd, [(bank.pregain >> 8) & 0xff, bank.pregain & 0xff]);
        case 0x15: {
          const b = bank.bands[args[0]];
          return this.reply(cmd, [args[0], (b.gain >> 8) & 0xff, b.gain & 0xff, b.freq >> 8, b.freq & 0xff, b.q >> 8, b.q & 0xff, b.type]);
        }
        case 0x0b:
          return this.reply(cmd, [2, 0x14]);
        case 0x09:
          return this.reply(cmd, [2]);
        case 0x02:
          return this.reply(cmd, [this.volume]);
        case 0x12:
          return this.reply(cmd, [this.mic]);
        case 0x20:
          return this.reply(cmd, [this.uac]);
      }
      return;
    }
    if (p[0] === 0xaa) {
      const s16 = (hi: number, lo: number) => {
        const u = (hi << 8) | lo;
        return u & 0x8000 ? u - 0x10000 : u;
      };
      switch (cmd) {
        case 0x16:
          this.slot = args[0];
          return;
        case 0x17:
          bank.pregain = s16(args[0], args[1]);
          return;
        case 0x18:
          return;
        case 0x15:
          bank.bands[args[0]] = { gain: s16(args[1], args[2]), freq: (args[3] << 8) | args[4], q: (args[5] << 8) | args[6], type: args[7] };
          return;
        case 0x02:
          this.volume = args[0];
          return;
        case 0x12:
          this.mic = args[0];
          return;
        case 0x20:
          this.uac = args[0];
          return;
        case 0x19:
          this.flash = { slot: args[0], user: structuredClone(this.banks[3]) };
          if (this.corruptSave) this.flash.user.bands[0].gain += 10;
          return;
      }
    }
  }

  /** Giả lập rút ra / cắm lại: RAM nạp lại từ flash. */
  powerCycle() {
    this.banks[3] = structuredClone(this.flash.user);
    this.slot = this.flash.slot;
  }
}
