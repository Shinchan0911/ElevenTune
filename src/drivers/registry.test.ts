import { describe, expect, it } from 'vitest';
import { identify, pickInterface } from './registry';
import type { HidDeviceDescriptor } from '../transport/HidTransport';

const desc = (vendorId: number, productId: number, productName: string, out: number[] = [2]): HidDeviceDescriptor => ({
  vendorId,
  productId,
  productName,
  outputReportIds: out,
  inputReportIds: out,
});

describe('identify — chỉ firmware JA11', () => {
  it('2972:0102 "JadeAudio JA11" → hỗ trợ, có driver', () => {
    const id = identify(desc(0x2972, 0x0102, 'JadeAudio JA11'));
    expect(id.supported).toBe(true);
    expect(id.family).toBe('fiio-ja11');
    expect(id.create).toBeTypeOf('function');
  });

  it('2972:0101 "JadeAudio JA11" (JA11 ở chế độ UAC 1.0) → vẫn hỗ trợ', () => {
    const id = identify(desc(0x2972, 0x0101, 'JadeAudio JA11'));
    expect(id.supported).toBe(true);
    expect(id.family).toBe('fiio-ja11');
    expect(id.message).toMatch(/UAC 1\.0/);
  });

  it('2972:0101 nhưng tên khác → không hỗ trợ', () => {
    expect(identify(desc(0x2972, 0x0101, 'FIIO Something')).supported).toBe(false);
  });

  it('đúng VID:PID nhưng sai tên → không hỗ trợ, không có driver', () => {
    const id = identify(desc(0x2972, 0x0102, 'Something Else'));
    expect(id.supported).toBe(false);
    expect(id.reason).toBe('ja11-name-mismatch');
    expect(id.create).toBeUndefined();
  });

  it('KT02H20 firmware gốc (31B2:0111 "KT02H20 HIFI Audio") → không hỗ trợ, không có driver', () => {
    const id = identify(desc(0x31b2, 0x0111, 'KT02H20 HIFI Audio'));
    expect(id.supported).toBe(false);
    expect(id.reason).toBe('ktmicro-stock');
    expect(id.create).toBeUndefined();
  });

  it('thiết bị FiiO khác → không hỗ trợ', () => {
    const id = identify(desc(0x2972, 0x0047, 'FIIO KA17'));
    expect(id.supported).toBe(false);
    expect(id.reason).toBe('other-fiio');
  });
});

describe('pickInterface', () => {
  it('chọn collection có output report 0x02', () => {
    const a = { descriptor: desc(0x2972, 0x0102, 'JadeAudio JA11', []) };
    const b = { descriptor: desc(0x2972, 0x0102, 'JadeAudio JA11', [0x4b]) };
    const c = { descriptor: desc(0x2972, 0x0102, 'JadeAudio JA11', [2]) };
    expect(pickInterface([a, b, c])).toBe(c);
  });
});
