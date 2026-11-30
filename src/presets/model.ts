/**
 * Preset EQ lưu trong thư viện local. Tần số là tần số THỰC (độc lập với hệ số tần số PEQ).
 */
import type { Band, FilterType } from '../drivers/types';

export interface Preset {
  id: string;
  name: string;
  /** Mô tả tự do, ví dụ "Cho HD600, bass ấm hơn". */
  description: string;
  /** Pregain thực (dB), cùng nghĩa với Preamp của AutoEQ/APO. */
  pregain: number;
  bands: Band[];
  createdAt: number;
  updatedAt: number;
  /** Nguồn: "local", "autoeq:<file>", "link"... */
  source?: string;
}

/** Ảnh chụp EQ dùng cho undo/redo, A/B, chia sẻ. */
export interface EqSnapshot {
  pregain: number;
  bands: Band[];
}

export const PRESET_BANDS = 5;
const DEFAULT_FREQS = [100, 300, 1000, 3000, 10000];
const TYPES: FilterType[] = ['PK', 'LS', 'HS', 'LP', 'HP'];

export function flatBand(i: number): Band {
  return { type: 'PK', freq: DEFAULT_FREQS[i] ?? 1000, gain: 0, q: 0.71, enabled: true };
}

export function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
}

const num = (v: unknown, def: number) => (typeof v === 'number' && Number.isFinite(v) ? v : def);

export function sanitizeBand(raw: unknown, i: number): Band {
  const r = (raw ?? {}) as Record<string, unknown>;
  const d = flatBand(i);
  return {
    type: TYPES.includes(r.type as FilterType) ? (r.type as FilterType) : 'PK',
    freq: Math.min(20000, Math.max(20, num(r.freq, d.freq))),
    gain: Math.min(12, Math.max(-12, num(r.gain, 0))),
    q: Math.min(10, Math.max(0.1, num(r.q, d.q))),
    enabled: r.enabled !== false,
  };
}

/** Chuẩn hoá đúng 5 band (thiếu thì thêm band phẳng, thừa thì cắt — dùng fitBands trước nếu cần giữ hình dạng). */
export function normalizeBands(bands: unknown[]): Band[] {
  const out = bands.slice(0, PRESET_BANDS).map((b, i) => sanitizeBand(b, i));
  while (out.length < PRESET_BANDS) out.push(flatBand(out.length));
  return out;
}

export function clampPregain(v: number): number {
  return Math.min(0, Math.max(-24, Math.round(num(v, 0) * 10) / 10));
}

/** Kiểm tra preset đọc từ storage / file. Trả null nếu không dùng được. */
export function sanitizePreset(raw: unknown): Preset | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.bands)) return null;
  const now = Date.now();
  return {
    id: typeof r.id === 'string' && r.id ? r.id : newId(),
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 80) : 'Preset',
    description: sanitizeDescription(r.description, r.tags),
    pregain: clampPregain(num(r.pregain, 0)),
    bands: normalizeBands(r.bands),
    createdAt: num(r.createdAt, now),
    updatedAt: num(r.updatedAt, now),
    source: typeof r.source === 'string' ? r.source : undefined,
  };
}

export const DESCRIPTION_MAX = 500;

/** Mô tả: cắt khoảng trắng, tối đa 500 ký tự. Preset cũ có `tags` → ghép thành mô tả. */
export function sanitizeDescription(description: unknown, legacyTags?: unknown): string {
  if (typeof description === 'string') return description.trim().slice(0, DESCRIPTION_MAX);
  if (Array.isArray(legacyTags)) {
    return legacyTags
      .filter((x): x is string => typeof x === 'string' && x.trim() !== '')
      .map((x) => x.trim())
      .join(', ')
      .slice(0, DESCRIPTION_MAX);
  }
  return '';
}
