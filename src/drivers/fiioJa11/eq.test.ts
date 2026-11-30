import { describe, expect, it } from 'vitest';
import { JA11_CAPABILITIES, FiioJa11Driver } from './FiioJa11Driver';
import {
  bandPayload,
  decodeBand,
  decodePregain,
  diffRegisters,
  encodeBand,
  encodePregain,
  parseBandData,
} from './eqCodec';
import { FakeJa11Device } from './testing/FakeJa11Device';
import type { Band, EqState } from '../types';

const caps = JA11_CAPABILITIES;
const band = (p: Partial<Band> = {}): Band => ({ type: 'PK', freq: 1000, gain: 0, q: 1, enabled: true, ...p });

describe('eqCodec', () => {
  it('band khớp capture devicePEQ: -4 dB, 250 Hz, Q5, PK', () => {
    const r = encodeBand(band({ freq: 250, gain: -4, q: 5 }), 1, caps.peq);
    expect(bandPayload(0, r)).toEqual([0, 0xff, 0xd8, 0x00, 0xfa, 0x01, 0xf4, 0]);
    expect(decodeBand(parseBandData(bandPayload(0, r))!.regs, 1)).toEqual(band({ freq: 250, gain: -4, q: 5 }));
  });

  it('clamp gain/Q/tần số theo capabilities', () => {
    const r = encodeBand(band({ freq: 50000, gain: 30, q: 50 }), 1, caps.peq);
    expect(r).toMatchObject({ freq: 20000, gainTenths: 120, qHundredths: 1000 });
    const r2 = encodeBand(band({ freq: 1, gain: -30, q: 0 }), 1, caps.peq);
    expect(r2).toMatchObject({ freq: 20, gainTenths: -120, qHundredths: 10 });
  });

  it('band tắt → gain 0', () => {
    expect(encodeBand(band({ gain: 6, enabled: false }), 1, caps.peq).gainTenths).toBe(0);
  });

  it('loại filter: PK 0, LS 1, HS 2, LP 4, HP 5', () => {
    expect((['PK', 'LS', 'HS', 'LP', 'HP'] as const).map((t) => encodeBand(band({ type: t }), 1, caps.peq).type)).toEqual([0, 1, 2, 4, 5]);
  });

  it('hệ số tần số 2.0: 1 kHz thực → thanh ghi 500 → đọc lại 1 kHz', () => {
    const r = encodeBand(band({ freq: 1000 }), 2, caps.peq);
    expect(r.freq).toBe(500);
    expect(decodeBand(r, 2).freq).toBe(1000);
  });

  it('pregain: thực = thanh ghi − 12 dB, làm tròn xuống, kẹp −24..0', () => {
    expect(encodePregain(0, caps.pregain)).toBe(120);
    expect(encodePregain(-12, caps.pregain)).toBe(0);
    expect(encodePregain(-24, caps.pregain)).toBe(-120);
    expect(encodePregain(-3.05, caps.pregain)).toBe(89); // xuống −3.1, không lên −3.0
    expect(encodePregain(5, caps.pregain)).toBe(120);
    expect(encodePregain(-40, caps.pregain)).toBe(-120);
    expect(decodePregain(90)).toBe(-3);
  });

  it('diffRegisters liệt kê khác biệt', () => {
    const a = { slot: 3, pregainTenths: 0, bands: [{ gainTenths: 10, freq: 100, qHundredths: 70, type: 0 }] };
    expect(diffRegisters(a, structuredClone(a))).toEqual([]);
    const b = structuredClone(a);
    b.bands[0].gainTenths = 20;
    b.slot = 4;
    expect(diffRegisters(a, b)).toHaveLength(2);
  });
});

async function setup() {
  const dev = new FakeJa11Device();
  const d = new FiioJa11Driver(dev);
  await d.connect();
  return { dev, d };
}

describe('FiioJa11Driver — EQ', () => {
  it('đọc EQ: slot, pregain thực, 5 band; không gửi lệnh ghi', async () => {
    const { dev, d } = await setup();
    dev.slot = 0;
    const eq = await d.readEq();
    expect(eq.presetId).toBe(0);
    expect(eq.eqEnabled).toBe(true);
    expect(eq.pregain).toBe(0);
    expect(eq.bands).toHaveLength(5);
    expect(eq.bands[0]).toMatchObject({ freq: 40, gain: -1.9 });
    expect(dev.sets).toEqual([]);
  }, 10000);

  it('slot 4 → EQ tắt', async () => {
    const { d } = await setup();
    expect((await d.readEq()).eqEnabled).toBe(false);
  }, 10000);

  it('mọi lệnh ghi bị chặn khi khoá ghi', async () => {
    const { dev, d } = await setup();
    await expect(d.applyBand(0, band())).rejects.toMatchObject({ code: 'blocked' });
    await expect(d.selectPreset(3)).rejects.toMatchObject({ code: 'blocked' });
    expect(dev.sets).toEqual([]);
  });

  it('chỉnh band khi đang ở preset khác → chọn USER1 trước rồi ghi band', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    await d.readEq(); // slot 4
    await d.applyBand(2, band({ freq: 3000, gain: 2.5, q: 1.4, type: 'HS' }));
    expect(dev.sets).toEqual([
      [0x16, 3],
      [0x15, 2, 0x00, 25, 0x0b, 0xb8, 0x00, 140, 2],
    ]);
    expect(dev.banks[3].bands[2]).toEqual({ gain: 25, freq: 3000, q: 140, type: 2 });
  }, 10000);

  it('không bao giờ ghi vào preset nhà máy', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    dev.slot = 0;
    await d.readEq();
    await d.applyPregain(-3);
    expect(dev.banks[0].pregain).toBe(120); // Vocal không đổi
    expect(dev.banks[3].pregain).toBe(90);
  }, 10000);

  it('bật/tắt EQ = chọn preset 4 / preset trước đó', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    dev.slot = 1;
    await d.readEq();
    await d.setEqEnabled(false);
    expect(dev.slot).toBe(4);
    await d.setEqEnabled(true);
    expect(dev.slot).toBe(1);
  }, 10000);

  it('preset không hợp lệ bị chặn', async () => {
    const { d } = await setup();
    d.setWriteLocked(false);
    await expect(d.selectPreset(9)).rejects.toMatchObject({ code: 'blocked' });
  });

  it('lưu USER1: pregain → số band 5 → 5 band → SAVE 3; đọc lại sau khi cắm lại khớp', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    dev.slot = 3;
    await d.readEq();
    const state: EqState = {
      presetId: 3,
      eqEnabled: true,
      pregain: -6,
      bands: [band({ freq: 60, gain: 4, type: 'LS' }), band({ freq: 250, gain: -2 }), band({ freq: 1000 }), band({ freq: 4000, gain: 3, q: 2 }), band({ freq: 9000, gain: 6, enabled: false, type: 'HS' })],
    };
    const ticket = await d.saveToDevice(state);
    expect(dev.sets.map((s) => s[0])).toEqual([0x17, 0x18, 0x15, 0x15, 0x15, 0x15, 0x15, 0x19]);
    expect(dev.sets.at(-1)).toEqual([0x19, 3]);
    expect(dev.sets[1]).toEqual([0x18, 5]);
    expect(ticket.reconnects).toBe(true);

    // Thiết bị rời USB và quay lại: driver MỚI đọc lại từ flash.
    dev.powerCycle();
    const d2 = new FiioJa11Driver(dev);
    expect(await d2.verifySaved(ticket)).toEqual([]);
    const eq = await d2.readEq();
    expect(eq.pregain).toBe(-6);
    expect(eq.bands[4].gain).toBe(0); // band tắt lưu với gain 0
  }, 15000);

  it('lưu khi EQ tắt → chọn 4 rồi SAVE 4', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    dev.slot = 3;
    await d.readEq();
    const ticket = await d.saveToDevice({ presetId: 3, eqEnabled: false, pregain: 0, bands: [] });
    expect(dev.sets).toEqual([
      [0x16, 4],
      [0x19, 4],
    ]);
    dev.powerCycle();
    expect(await new FiioJa11Driver(dev).verifySaved(ticket)).toEqual([]);
  }, 10000);

  it('không lưu được khi đang ở preset nhà máy', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    dev.slot = 2;
    const eq = await d.readEq();
    await expect(d.saveToDevice(eq)).rejects.toMatchObject({ code: 'blocked' });
    expect(dev.sets.some((s) => s[0] === 0x19)).toBe(false);
  }, 10000);

  it('flash lệch → verify báo khác biệt', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    dev.slot = 3;
    dev.corruptSave = true;
    const eq = await d.readEq();
    const ticket = await d.saveToDevice(eq);
    dev.powerCycle();
    const diffs = await new FiioJa11Driver(dev).verifySaved(ticket);
    expect(diffs).toHaveLength(1);
    expect(diffs[0]).toMatch(/Band 1/);
  }, 15000);
});
