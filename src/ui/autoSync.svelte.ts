/**
 * Tự đồng bộ với DAC — thay cho nút "Đọc lại":
 * - Quay lại cửa sổ ElevenTune → đọc lại âm lượng / mic / UAC.
 * - Đang mở trang Thiết bị → đọc âm lượng mỗi 3 giây (âm lượng hay bị đổi từ nút tai nghe, điện thoại).
 * - Thứ gì chưa đọc được (thông tin, EQ, cài đặt, dongle không trả lời) → tự thử lại, giãn dần 5 s → 10 s → 30 s → 60 s.
 * Chỉ chạy khi cửa sổ đang hiện; không đọc khi đang lưu, đang ghi hoặc người dùng vừa kéo âm lượng. Đọc nền không hiện lỗi.
 */
import { app } from './app.svelte';

const POLL_MS = 3000;
const BACKOFF = [5000, 10000, 30000, 60000];

let retryAt = 0;
let fails = 0;
let lastPoll = 0;
let busy = false;

function resetRetry() {
  fails = 0;
  retryAt = 0;
}

/** Còn thiếu gì cần đọc lại? */
function missing(): 'info' | 'eq' | 'settings' | null {
  if (app.noReply || !app.info?.firmwareVersion) return 'info';
  const d = app.driver;
  if (d?.readEq && d.capabilities.peq.implemented && !app.eq) return 'eq';
  const s = app.settings;
  if (d?.readSettings && (!s || s.volume === null || s.mic === null || s.uacMode === null)) return 'settings';
  return null;
}

async function tick() {
  if (busy || document.hidden || !app.canSync) return;
  const now = performance.now();
  busy = true;
  try {
    const need = missing();
    if (need) {
      if (now < retryAt) return;
      let ok = false;
      if (need === 'info') {
        ok = await app.refreshInfo({ silent: true });
        if (ok) await app.loadEq({ silent: true });
      } else if (need === 'eq') {
        await app.loadEq({ silent: true });
        ok = !!app.eq;
      } else {
        await app.loadSettings({ silent: true, attempts: 1, background: true });
        ok = missing() !== 'settings';
      }
      if (ok) resetRetry();
      else retryAt = performance.now() + BACKOFF[Math.min(fails++, BACKOFF.length - 1)];
      return;
    }
    resetRetry();
    if (app.tab === 'device' && now - lastPoll >= POLL_MS) {
      lastPoll = now;
      await app.loadSettings({ silent: true, attempts: 1, background: true });
    }
  } finally {
    busy = false;
  }
}

function onFocus() {
  if (!app.canSync) return;
  resetRetry();
  lastPoll = performance.now();
  void app.loadSettings({ silent: true, attempts: 1, background: true });
}

if (typeof window !== 'undefined') {
  setInterval(() => void tick(), 1000);
  window.addEventListener('focus', onFocus);
}
