import { describe, expect, it } from 'vitest';
import { FiioJa11Driver } from './FiioJa11Driver';
import { FakeJa11Device } from './testing/FakeJa11Device';

async function setup() {
  const dev = new FakeJa11Device();
  const d = new FiioJa11Driver(dev);
  await d.connect();
  return { dev, d };
}

describe('FiioJa11Driver — cài đặt thiết bị (M6)', () => {
  it('đọc âm lượng, mic, UAC; chỉ gửi lệnh đọc', async () => {
    const { dev, d } = await setup();
    expect(await d.readSettings()).toEqual({ volume: 60, mic: true, uacMode: 1 });
    expect(dev.sets).toEqual([]);
  }, 10000);

  it('giá trị lạ → null (không hiển thị sai)', async () => {
    const { dev, d } = await setup();
    dev.volume = 200;
    dev.mic = 7;
    dev.uac = 9;
    expect(await d.readSettings()).toEqual({ volume: null, mic: null, uacMode: null });
  }, 10000);

  it('âm lượng: gửi 0x02 với bậc nguyên, kẹp 0–60', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    await d.setVolume(42.4);
    expect(dev.sets.at(-1)).toEqual([0x02, 42]);
    await d.setVolume(99);
    expect(dev.volume).toBe(60);
    await d.setVolume(-5);
    expect(dev.volume).toBe(0);
    await expect(d.setVolume(NaN)).rejects.toMatchObject({ code: 'blocked' });
  }, 10000);

  it('mic và UAC: đúng byte; UAC lạ bị chặn', async () => {
    const { dev, d } = await setup();
    d.setWriteLocked(false);
    await d.setMic(false);
    expect(dev.sets.at(-1)).toEqual([0x12, 0]);
    await d.setUacMode(0);
    expect(dev.sets.at(-1)).toEqual([0x20, 0]);
    await expect(d.setUacMode(5)).rejects.toMatchObject({ code: 'blocked' });
  }, 10000);

  it('khoá ghi chặn mọi cài đặt', async () => {
    const { dev, d } = await setup();
    await expect(d.setVolume(10)).rejects.toMatchObject({ code: 'blocked' });
    await expect(d.setMic(true)).rejects.toMatchObject({ code: 'blocked' });
    await expect(d.setUacMode(0)).rejects.toMatchObject({ code: 'blocked' });
    expect(dev.sets).toEqual([]);
  });
});
