import { describe, expect, it } from 'vitest';
import { fromDeviceFreq, realFreqRange, toDeviceFreq } from './freqFactor';

describe('hệ số tần số PEQ', () => {
  it('hệ số 1.0 không đổi giá trị', () => {
    expect(toDeviceFreq(1000, 1, 20, 20000)).toBe(1000);
    expect(fromDeviceFreq(1000, 1)).toBe(1000);
  });

  it('hệ số 2.0: muốn nghe 1 kHz thì gửi 500 Hz, đọc 500 về thành 1 kHz', () => {
    expect(toDeviceFreq(1000, 2, 20, 20000)).toBe(500);
    expect(fromDeviceFreq(500, 2)).toBe(1000);
  });

  it('hệ số 1.83 làm tròn về Hz nguyên', () => {
    expect(toDeviceFreq(1000, 1.83, 20, 20000)).toBe(546);
  });

  it('kẹp vào dải thiết bị nhận', () => {
    expect(toDeviceFreq(20, 2, 20, 20000)).toBe(20);
    expect(toDeviceFreq(100000, 0.5, 20, 20000)).toBe(20000);
  });

  it('dải tần số thực hiển thị', () => {
    expect(realFreqRange(20, 20000, 1)).toEqual({ min: 20, max: 20000 });
    expect(realFreqRange(20, 20000, 2)).toEqual({ min: 40, max: 20000 });
  });
});
