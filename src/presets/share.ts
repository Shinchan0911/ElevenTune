/**
 * Chia sẻ preset bằng MÃ (không cần tài khoản, không có server):
 *   eleventune:v1.<base64url(JSON gọn)>
 * Người gửi chép mã, người nhận dán vào ElevenTune (tab Preset → Dán văn bản).
 * Bản web còn nhận được dạng link <app>#eq=v1.… (phần # không bao giờ được gửi lên máy chủ).
 */
import { AppError } from '../i18n/errors';
import type { Band, FilterType } from '../drivers/types';
import { clampPregain, normalizeBands } from './model';

export interface SharedEq {
  name: string;
  /** Mô tả (tuỳ chọn). */
  description?: string;
  pregain: number;
  bands: Band[];
}

const TYPES: FilterType[] = ['PK', 'LS', 'HS', 'LP', 'HP'];
const PREFIX = 'v1.';
export const HASH_KEY = 'eq';
const MAX_LEN = 4000;

function b64urlEncode(s: string): string {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(s: string): string {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

const r1 = (v: number) => Math.round(v * 10) / 10;
const r2 = (v: number) => Math.round(v * 100) / 100;

export function encodeShare(eq: SharedEq): string {
  const compact = {
    n: eq.name.slice(0, 80),
    ...(eq.description ? { d: eq.description.slice(0, 500) } : {}),
    p: r1(eq.pregain),
    b: eq.bands.map((b) => [TYPES.indexOf(b.type), Math.round(b.freq), r1(b.gain), r2(b.q), b.enabled ? 1 : 0]),
  };
  return PREFIX + b64urlEncode(JSON.stringify(compact));
}

/** Giải mã; ném lỗi rõ ràng nếu link hỏng. Giá trị luôn được kẹp trong giới hạn. */
export function decodeShare(code: string): SharedEq {
  if (!code.startsWith(PREFIX)) throw new AppError('err.shareVersion');
  if (code.length > MAX_LEN) throw new AppError('err.shareLong');
  let raw: unknown;
  try {
    raw = JSON.parse(b64urlDecode(code.slice(PREFIX.length)));
  } catch {
    throw new AppError('err.shareBroken');
  }
  const r = raw as { n?: unknown; d?: unknown; p?: unknown; b?: unknown };
  if (!Array.isArray(r.b)) throw new AppError('err.shareNoBands');
  const bands = normalizeBands(
    r.b.map((x) => {
      const a = Array.isArray(x) ? x : [];
      return { type: TYPES[Number(a[0])] ?? 'PK', freq: Number(a[1]), gain: Number(a[2]), q: Number(a[3]), enabled: a[4] !== 0 };
    }),
  );
  const description = typeof r.d === 'string' ? r.d.trim().slice(0, 500) : '';
  return {
    name: typeof r.n === 'string' && r.n.trim() ? r.n.trim().slice(0, 80) : 'Preset được chia sẻ',
    ...(description ? { description } : {}),
    pregain: clampPregain(Number(r.p)),
    bands,
  };
}

export const CODE_PREFIX = 'eleventune:';

/** Mã chia sẻ để chép/dán. */
export function toShareCode(eq: SharedEq): string {
  return CODE_PREFIX + encodeShare(eq);
}

/**
 * Nhận dạng mã chia sẻ trong văn bản dán vào: "eleventune:v1.…", "v1.…" hoặc link có "#eq=".
 * Trả null nếu văn bản không phải mã chia sẻ; ném lỗi nếu là mã nhưng hỏng.
 */
export function parseShareCode(text: string): SharedEq | null {
  const t = text.trim().replace(/\s+/g, '');
  if (t.startsWith(CODE_PREFIX)) return decodeShare(t.slice(CODE_PREFIX.length));
  if (t.startsWith(PREFIX)) return decodeShare(t);
  const at = t.indexOf(`#${HASH_KEY}=`);
  if (at >= 0) return readShareFromHash(t.slice(at));
  return null;
}

export function shareUrl(base: string, eq: SharedEq): string {
  return `${base.split('#')[0]}#${HASH_KEY}=${encodeShare(eq)}`;
}

/** Đọc preset từ location.hash ("#eq=..."). null nếu không có. Ném lỗi nếu có mà hỏng. */
export function readShareFromHash(hash: string): SharedEq | null {
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  const params = new URLSearchParams(h);
  const code = params.get(HASH_KEY);
  return code ? decodeShare(code) : null;
}
