/**
 * Chế độ demo — CHỈ bản dev (`npm run dev`), dùng để chụp ảnh màn hình cho README:
 *   http://localhost:5173/?demo=eq|presets|device|autoeq|taste&lang=vi
 * Kết nối thiết bị mô phỏng, điền EQ + vài preset mẫu, mở đúng trang. Bản build không có file này.
 */
import type { Band } from '../drivers/types';
import { newId } from '../presets/model';
import { setLocale } from '../i18n/index.svelte';
import { app } from './app.svelte';
import { presets } from './presets.svelte';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pk = (freq: number, gain: number, q: number, type: Band['type'] = 'PK'): Band => ({ type, freq, gain, q, enabled: true });

const DEMO: { name: string; description: string; pregain: number; bands: Band[] }[] = [
  { name: 'Moondrop Chu 2 (AutoEQ)', description: 'Mục tiêu: Harman in-ear 2019', pregain: -4.2, bands: [pk(105, 3.5, 0.7, 'LS'), pk(170, -2.5, 0.6), pk(660, 1.6, 1.2), pk(6200, 4, 2.2), pk(10000, -3, 0.7, 'HS')] },
  { name: 'Gaming', description: 'Tiếng bước chân rõ, bass gọn', pregain: -4, bands: [pk(80, -2, 0.7, 'LS'), pk(250, -1.5, 1), pk(2000, 2.5, 1.2), pk(4500, 4, 1.5), pk(9000, 2, 0.7, 'HS')] },
  { name: 'Xem phim', description: 'Thoại rõ, bass sâu', pregain: -5, bands: [pk(60, 5, 0.7, 'LS'), pk(300, -1, 1), pk(1500, 2, 1), pk(3500, 1.5, 1.4), pk(10000, 1, 0.7, 'HS')] },
  { name: 'Ấm áp', description: 'Bớt chói khi nghe lâu', pregain: -3, bands: [pk(120, 3, 0.7, 'LS'), pk(500, 1, 1), pk(3000, -1.5, 1.2), pk(6500, -2.5, 2), pk(9000, -2, 0.7, 'HS')] },
];

async function until(cond: () => boolean, ms = 15000) {
  const end = performance.now() + ms;
  while (!cond() && performance.now() < end) await sleep(50);
}

export async function runDemo(view: string, lang: string | null) {
  if (lang) setLocale(lang);
  await presets.whenReady();
  const now = Date.now();
  for (const [i, p] of DEMO.entries()) {
    if (!presets.list.some((x) => x.name === p.name)) await presets.put({ id: newId(), ...p, createdAt: now - i * 864e5, updatedAt: now - i * 864e5, source: 'local' });
  }
  await app.connectMock();
  await until(() => !!app.eq && app.status === 'connected');
  const first = presets.list.find((x) => x.name === DEMO[0].name)!;
  await presets.apply(first, { stay: true });
  await until(() => presets.currentId === first.id);

  if (view === 'autoeq' || view === 'taste') {
    app.tab = 'tools';
    await sleep(300);
    [...document.querySelectorAll<HTMLButtonElement>('.tcard')][view === 'autoeq' ? 1 : 0]?.click();
    if (view === 'autoeq') {
      await sleep(300);
      const input = document.querySelector<HTMLInputElement>('#aeq-hp');
      if (input) {
        input.value = 'moondrop chu 2';
        input.dispatchEvent(new Event('focus'));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        await until(() => !!document.querySelector('.hits button .hs'));
        document.querySelector<HTMLButtonElement>('.hits button:has(.hs)')?.click();
        await until(() => document.querySelectorAll('.band').length > 0);
        input.blur();
      }
    }
    return;
  }
  app.tab = view === 'presets' || view === 'device' ? view : 'eq';
}
