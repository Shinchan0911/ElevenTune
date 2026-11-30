/**
 * Chuyển động: ngắn (≤ 250 ms), chỉ transform/opacity. Tôn trọng "giảm chuyển động" của Windows
 * (Settings → Accessibility → Visual effects → Animation effects): tắt thì mọi hiệu ứng = 0 ms.
 */
import { cubicOut } from 'svelte/easing';
import type { TransitionConfig } from 'svelte/transition';

export function reducedMotion(): boolean {
  return typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Trang mới: mờ dần + trượt lên 6 px. */
export function pageIn(_node: Element): TransitionConfig {
  if (reducedMotion()) return { duration: 0 };
  return { duration: 180, easing: cubicOut, css: (t) => `opacity:${t};transform:translateY(${(1 - t) * 6}px)` };
}

/** Thông báo trượt vào từ phải. */
export function toastIn(_node: Element): TransitionConfig {
  if (reducedMotion()) return { duration: 0 };
  return { duration: 200, easing: cubicOut, css: (t) => `opacity:${t};transform:translateX(${(1 - t) * 24}px)` };
}

export function fadeOut(_node: Element): TransitionConfig {
  if (reducedMotion()) return { duration: 0 };
  return { duration: 120, css: (t) => `opacity:${t}` };
}
