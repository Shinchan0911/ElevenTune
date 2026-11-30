import { describe, expect, it } from 'vitest';
import { formatMarkdown, formatText, parseCapture, parseHex, toCapture, type LogEntry } from './hidLog';
import { describeFiioEntry } from '../drivers/fiioJa11/describe';
import sampleCapture from '../../docs/samples/ja11-sample-capture.json?raw';

const sample: LogEntry[] = [
  { t: 0, dir: 'mark', label: 'Đọc firmware' },
  { t: 1.25, dir: 'tx', reportId: 2, data: [0xbb, 0x0b, 0, 0, 0x0b, 0, 0, 0xee] },
  { t: 9.5, dir: 'rx', reportId: 2, data: [0xbb, 0x0b, 0, 0, 0x0b, 2, 2, 0x14, 0xb6, 0xee, 0, 0] },
];

describe('hex', () => {
  it('parseHex nhận nhiều kiểu phân cách', () => {
    expect(parseHex('aa 0a 00')).toEqual([0xaa, 0x0a, 0]);
    expect(parseHex('AA:0A-00')).toEqual([0xaa, 0x0a, 0]);
    expect(parseHex('')).toEqual([]);
    expect(() => parseHex('zz')).toThrow();
    expect(() => parseHex('abc')).toThrow();
  });
});

describe('file capture', () => {
  it('xuất rồi đọc lại giữ nguyên dữ liệu', () => {
    const cap = toCapture(sample, 'eleventune', { vendorId: 0x2972, productId: 0x0102, productName: 'JadeAudio JA11' });
    const back = parseCapture(JSON.stringify(cap));
    expect(back.entries).toEqual([
      { t: 0, dir: 'mark', label: 'Đọc firmware' },
      { t: 1.3, dir: 'tx', reportId: 2, data: sample[1].data },
      { t: 9.5, dir: 'rx', reportId: 2, data: sample[2].data },
    ]);
    expect(back.device?.productName).toBe('JadeAudio JA11');
  });

  it('báo lỗi rõ ràng với file sai', () => {
    expect(() => parseCapture('not json')).toThrow(/JSON/);
    expect(() => parseCapture('{}')).toThrow(/format/);
    expect(() => parseCapture(JSON.stringify({ format: 'eleventune-hid-capture', version: 1, entries: [{ dir: 'x' }] }))).toThrow(/#1/);
  });
});

describe('giải mã JA11', () => {
  it('GET / REPLY firmware', () => {
    expect(describeFiioEntry(sample[1])).toMatchObject({ kind: 'GET', status: 'known' });
    expect(describeFiioEntry(sample[2])).toMatchObject({ kind: 'REPLY', detail: '2.20' });
  });

  it('band PEQ từ capture thật', () => {
    const s = describeFiioEntry({ t: 0, dir: 'rx', reportId: 2, data: [187, 11, 0, 0, 21, 8, 0, 255, 216, 0, 250, 1, 244, 0, 204, 238] });
    expect(s?.detail).toBe('band 0: -4.0 dB · 250 Hz · Q 5.00 · PK');
  });

  it('pregain hiển thị cả thanh ghi và giá trị thực (−12 dB)', () => {
    const s = describeFiioEntry({ t: 0, dir: 'tx', reportId: 2, data: [0xaa, 0x0a, 0, 0, 0x17, 2, 0x00, 0x78, 0, 0xee] });
    expect(s?.detail).toBe('thanh ghi +12.0 dB → thực +0.0 dB');
  });

  it('lệnh lạ được đánh dấu "unknown" kèm dữ liệu', () => {
    const s = describeFiioEntry({ t: 0, dir: 'tx', reportId: 2, data: [0xaa, 0x0a, 0, 0, 0x42, 1, 7, 0, 0xee] });
    expect(s).toMatchObject({ kind: 'SET', name: '0x42', status: 'unknown', detail: 'data 07' });
  });

  it('lệnh cấm và report bootloader được gắn cờ', () => {
    expect(describeFiioEntry({ t: 0, dir: 'tx', reportId: 2, data: [0xaa, 0x0a, 0, 0, 0x21, 1, 0, 0, 0xee] })?.status).toBe('forbidden');
    expect(describeFiioEntry({ t: 0, dir: 'tx', reportId: 0x54, data: [1, 2, 3] })?.status).toBe('forbidden');
  });

  it('xuất TXT và Markdown', () => {
    const txt = formatText(sample, describeFiioEntry, ['test']);
    expect(txt).toContain('==== Đọc firmware ====');
    expect(txt).toContain('REPLY 0x0B Phiên bản firmware — 2.20');
    const md = formatMarkdown(sample, describeFiioEntry, 'Firmware');
    expect(md).toContain('| **mốc** |');
    expect(md).toContain('`bb 0b 00 00 0b 02 02 14 b6 ee 00 00`');
  });
});

describe('file mẫu docs/samples', () => {
  it('ja11-sample-capture.json đọc được và giải mã đúng', () => {
    const { entries } = parseCapture(sampleCapture);
    const summaries = entries.map((e) => describeFiioEntry(e));
    expect(summaries.some((s) => s?.detail === '2.20')).toBe(true);
    expect(summaries.filter((s) => s?.status === 'unknown')).toHaveLength(1);
  });
});
