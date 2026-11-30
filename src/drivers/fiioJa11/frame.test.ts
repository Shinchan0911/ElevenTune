import { describe, expect, it } from 'vitest';
import {
  buildGet,
  buildSet,
  CMD,
  crc8Maxim,
  decodeFirmware,
  decodeSampleRate,
  FrameBlockedError,
  int16BE,
  parseReply,
  readInt16BE,
} from './frame';

const u8 = (a: number[]) => new Uint8Array(a);
/** Pad tới 20 byte như input report thật. */
const pad = (a: number[]) => u8([...a, ...Array(Math.max(0, 20 - a.length)).fill(0)]);

describe('buildGet / buildSet — khớp byte devicePEQ', () => {
  it('GET không tham số: BB 0B 00 00 CMD 00 00 EE', () => {
    expect([...buildGet(CMD.PRESET)]).toEqual([0xbb, 0x0b, 0, 0, 0x16, 0, 0, 0xee]);
    expect([...buildGet(CMD.FIRMWARE)]).toEqual([0xbb, 0x0b, 0, 0, 0x0b, 0, 0, 0xee]);
  });

  it('GET band có chỉ số: BB 0B 00 00 15 01 idx 00 EE', () => {
    expect([...buildGet(CMD.BAND, [3])]).toEqual([0xbb, 0x0b, 0, 0, 0x15, 1, 3, 0, 0xee]);
  });

  it('SET band khớp capture JA11 (devicePEQ tests/captures)', () => {
    // band 0: -4.0 dB, 250 Hz, Q 5.00, PK
    const data = [0, ...int16BE(-40), 0x00, 0xfa, 0x01, 0xf4, 0];
    expect([...buildSet(CMD.BAND, data)]).toEqual([170, 10, 0, 0, 21, 8, 0, 255, 216, 0, 250, 1, 244, 0, 0, 238]);
  });

  it('SET save USER1 khớp capture: AA 0A 00 00 19 01 03 00 EE', () => {
    expect([...buildSet(CMD.SAVE, [3])]).toEqual([170, 10, 0, 0, 25, 1, 3, 0, 238]);
  });
});

describe('allowlist an toàn', () => {
  it('chặn factory reset / save v2 (0x21) và reset 0x1B', () => {
    expect(() => buildSet(0x21, [0])).toThrow(FrameBlockedError);
    expect(() => buildSet(0x1b, [])).toThrow(FrameBlockedError);
    expect(() => buildGet(0x21)).toThrow(FrameBlockedError);
  });

  it('chặn lệnh thiết bị JA11 không có (DAC filter, balance)', () => {
    expect(() => buildSet(0x11, [1])).toThrow(FrameBlockedError);
    expect(() => buildSet(0x03, [1])).toThrow(FrameBlockedError);
    expect(() => buildSet(0x07, [0, 0])).toThrow(FrameBlockedError);
  });

  it('chỉ cho đặt số band = 5 (không bao giờ 0x18 ← 1)', () => {
    expect(() => buildSet(CMD.BAND_COUNT, [1])).toThrow(FrameBlockedError);
    expect([...buildSet(CMD.BAND_COUNT, [5])]).toEqual([170, 10, 0, 0, 24, 1, 5, 0, 238]);
  });

  it('từ chối byte ngoài 0..255', () => {
    expect(() => buildSet(CMD.PRESET, [256])).toThrow(RangeError);
    expect(() => buildGet(CMD.BAND, [-1])).toThrow(RangeError);
  });
});

describe('parseReply — reply thật của JA11', () => {
  it('band 0 từ capture devicePEQ', () => {
    const r = parseReply(pad([187, 11, 0, 0, 21, 8, 0, 255, 216, 0, 250, 1, 244, 0, 204, 238]));
    expect(r?.cmd).toBe(0x15);
    expect([...r!.data]).toEqual([0, 255, 216, 0, 250, 1, 244, 0]);
    expect(r?.crc).toBe(0xcc);
    expect(readInt16BE(r!.data[1], r!.data[2])).toBe(-40);
  });

  it('firmware JA11 V2.2 (Contour): bb 0b 00 00 0b 02 02 14 b6 ee → "2.20"', () => {
    const r = parseReply(pad([0xbb, 0x0b, 0, 0, 0x0b, 0x02, 0x02, 0x14, 0xb6, 0xee]));
    expect(r?.cmd).toBe(CMD.FIRMWARE);
    expect(decodeFirmware(r!.data)).toBe('2.20');
  });

  it('firmware model khác: 3 byte không CRC → "x.y.z"', () => {
    const r = parseReply(pad([0xbb, 0x0b, 0, 0, 0x0b, 0x03, 1, 2, 3, 0xee]));
    expect(decodeFirmware(r!.data)).toBe('1.2.3');
  });

  it('bỏ byte report ID ở đầu (hidapi)', () => {
    const r = parseReply(pad([0x02, 187, 11, 0, 0, 22, 1, 3, 69, 238]));
    expect(r?.cmd).toBe(0x16);
    expect(r?.data[0]).toBe(3);
  });

  it('chấp nhận đuôi rác khác 0 sau EE', () => {
    const r = parseReply(u8([187, 11, 0, 0, 24, 1, 5, 148, 238, 0xab, 0xee, 0x12]));
    expect(r?.data[0]).toBe(5);
  });

  it('trả null với rác / thiếu terminator', () => {
    expect(parseReply(u8([1, 2, 3]))).toBeNull();
    expect(parseReply(u8([0xaa, 0x0a, 0, 0, 0x16, 1, 3, 0, 0xee]))).toBeNull();
    expect(parseReply(u8([187, 11, 0, 0, 21, 8, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]))).toBeNull();
  });
});

describe('CRC-8/MAXIM trên SEQ..DATA khớp reply thật', () => {
  it.each([
    [[0x00, 0x0b, 0x02, 0x02, 0x14], 0xb6],
    [[0, 0x15, 8, 0, 0xff, 0xd8, 0, 0xfa, 1, 0xf4, 0], 0xcc],
    [[0, 0x18, 1, 5], 0x94],
    [[0, 0x17, 2, 0, 0x5a], 0x54],
  ])('%j → %i', (bytes, crc) => {
    expect(crc8Maxim(bytes)).toBe(crc);
  });
});

describe('mã hoá giá trị', () => {
  it('int16BE / readInt16BE khứ hồi', () => {
    for (const v of [-240, -120, -40, -1, 0, 1, 90, 120]) {
      const [hi, lo] = int16BE(v);
      expect(readInt16BE(hi, lo)).toBe(v);
    }
    expect(int16BE(-30)).toEqual([0xff, 0xe2]);
  });

  it('tần số mẫu', () => {
    expect(decodeSampleRate(u8([2]))).toBe('48 kHz');
    expect(decodeSampleRate(u8([7]))).toBe('352.8 kHz');
    expect(decodeSampleRate(u8([99]))).toBe('#99');
  });
});
