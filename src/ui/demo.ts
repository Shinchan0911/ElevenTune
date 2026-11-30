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
import { media } from './media.svelte';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pk = (freq: number, gain: number, q: number, type: Band['type'] = 'PK'): Band => ({ type, freq, gain, q, enabled: true });

type DemoPreset = { name: string; description: string; pregain: number; bands: Band[] };
const BANDS = {
  chu2: [pk(105, 3.5, 0.7, 'LS'), pk(170, -2.5, 0.6), pk(660, 1.6, 1.2), pk(6200, 4, 2.2), pk(10000, -3, 0.7, 'HS')],
  gaming: [pk(80, -2, 0.7, 'LS'), pk(250, -1.5, 1), pk(2000, 2.5, 1.2), pk(4500, 4, 1.5), pk(9000, 2, 0.7, 'HS')],
  movie: [pk(60, 5, 0.7, 'LS'), pk(300, -1, 1), pk(1500, 2, 1), pk(3500, 1.5, 1.4), pk(10000, 1, 0.7, 'HS')],
  warm: [pk(120, 3, 0.7, 'LS'), pk(500, 1, 1), pk(3000, -1.5, 1.2), pk(6500, -2.5, 2), pk(9000, -2, 0.7, 'HS')],
};
function demoPresets(lang: string | null): DemoPreset[] {
  const vi = lang === 'vi';
  return [
    { name: 'Moondrop Chu 2 (AutoEQ)', description: vi ? 'Mục tiêu: Harman in-ear 2019' : 'Target: Harman in-ear 2019', pregain: -4.2, bands: BANDS.chu2 },
    { name: 'Gaming', description: vi ? 'Tiếng bước chân rõ, bass gọn' : 'Clear footsteps, tight bass', pregain: -4, bands: BANDS.gaming },
    { name: vi ? 'Xem phim' : 'Movies', description: vi ? 'Thoại rõ, bass sâu' : 'Clear dialogue, deep bass', pregain: -5, bands: BANDS.movie },
    { name: vi ? 'Ấm áp' : 'Warm', description: vi ? 'Bớt chói khi nghe lâu' : 'Less harsh for long sessions', pregain: -3, bands: BANDS.warm },
  ];
}

async function until(cond: () => boolean, ms = 15000) {
  const end = performance.now() + ms;
  while (!cond() && performance.now() < end) await sleep(50);
}

/** Ảnh bìa mẫu (tự vẽ, không dùng ảnh bìa thật). */
const COVER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff7a59"/><stop offset=".55" stop-color="#c2417a"/><stop offset="1" stop-color="#3b2a8f"/></linearGradient></defs><rect width="120" height="120" fill="url(#g)"/><circle cx="60" cy="60" r="34" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="3"/><circle cx="60" cy="60" r="9" fill="rgba(255,255,255,.85)"/></svg>`,
  );

export async function runDemo(view: string, lang: string | null) {
  if (lang) setLocale(lang);
  media.setDemo(
    { title: 'Funkorama', artist: 'Kevin MacLeod', album: 'Funk', playing: true, app: 'Music', canPrev: true, canNext: true, thumb: COVER },
    [0.62, 0.55],
  );
  await presets.whenReady();
  const now = Date.now();
  const DEMO = demoPresets(lang);
  for (const [i, p] of DEMO.entries()) {
    if (!presets.list.some((x) => x.name === p.name)) await presets.put({ id: newId(), ...p, createdAt: now - i * 864e5, updatedAt: now - i * 864e5, source: 'local' });
  }
  await app.connectMock();
  await until(() => !!app.eq && app.status === 'connected');
  const first = presets.list.find((x) => x.name === DEMO[0].name)!;
  await presets.apply(first, { stay: true });
  await until(() => presets.currentId === first.id);

  if (view === 'tools' || view === 'settings') {
    app.tab = view;
    return;
  }
  if (view === 'taste' || view === 'taste-done') {
    app.tab = 'tools';
    await sleep(300);
    document.querySelectorAll<HTMLButtonElement>('.tcard')[0]?.click();
    await sleep(300);
    document.querySelector<HTMLButtonElement>('.intro .btn.primary')?.click();
    await until(() => !!document.querySelector('.choices'));
    // Ảnh chụp: không chờ tải bài mẫu qua mạng — giả như đã phát.
    document.querySelector('audio')?.dispatchEvent(new Event('playing'));
    const rounds = view === 'taste' ? 3 : 9;
    for (let i = 0; i < rounds; i++) {
      const btns = document.querySelectorAll<HTMLButtonElement>('.choices .btn');
      btns[i % 2 === 0 ? 0 : 2]?.click();
      await sleep(250);
    }
    if (view === 'taste') document.querySelectorAll<HTMLButtonElement>('.ab .side')[1]?.click();
    return;
  }
  if (view === 'autoeq') {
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
