import { describe, expect, it } from 'vitest';
import { checkFirmware } from './versions';

describe('checkFirmware', () => {
  it('V2.2 ("2.20") đã kiểm thử', () => {
    expect(checkFirmware('2.20').kind).toBe('tested');
  });
  it('phiên bản lạ → untested', () => {
    expect(checkFirmware('2.30')).toEqual({ kind: 'untested', version: '2.30' });
  });
  it('không đọc được → unreadable', () => {
    expect(checkFirmware(null).kind).toBe('unreadable');
  });
});
