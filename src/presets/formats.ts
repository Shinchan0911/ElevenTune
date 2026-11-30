/**
 * Nhập/xuất preset:
 * - AutoEQ "ParametricEQ.txt" và Equalizer APO (cùng cú pháp "Preamp:" / "Filter n: ON PK Fc … Hz Gain … dB Q …").
 * - JSON của ElevenTune (1 preset hoặc cả thư viện).
 * Thuần, có unit test.
 */
import { AppError } from '../i18n/errors';
import type { Band, FilterType } from '../drivers/types';
import { clampPregain, newId, sanitizePreset, type Preset } from './model';

export interface ParsedEq {
  pregain: number;
  /** Tất cả band đọc được (có thể > 5 — gom bằng fitBands). */
  bands: Band[];
  warnings: string[];
}

const APO_TYPES: Record<string, FilterType> = {
  PK: 'PK',
  PEQ: 'PK',
  MODAL: 'PK',
  LS: 'LS',
  LSC: 'LS',
  LSQ: 'LS',
  HS: 'HS',
  HSC: 'HS',
  HSQ: 'HS',
  LP: 'LP',
  LPQ: 'LP',
  HP: 'HP',
  HPQ: 'HP',
};

const FILTER_RE =
  /^\s*Filter\s*\d*\s*:\s*(ON|OFF)\s+([A-Za-z]+)(?:\s+(\d+(?:\.\d+)?)\s*dB)?\s+Fc\s+(-?[\d.]+)\s*Hz(?:\s+Gain\s+(-?[\d.]+)\s*dB)?(?:\s+Q\s+([\d.]+))?/i;
const PREAMP_RE = /^\s*Preamp\s*:\s*(-?[\d.]+)\s*dB/i;

/** Đọc văn bản AutoEQ / Equalizer APO. Ném lỗi nếu không có filter nào. */
export function parseApo(text: string): ParsedEq {
  const warnings: string[] = [];
  const bands: Band[] = [];
  let preamp = 0;
  let sawPreamp = false;
  text.split(/\r?\n/).forEach((line, idx) => {
    const pm = PREAMP_RE.exec(line);
    if (pm) {
      preamp += parseFloat(pm[1]);
      sawPreamp = true;
      return;
    }
    const m = FILTER_RE.exec(line);
    if (!m) return;
    const [, onOff, rawType, slope, fc, gain, q] = m;
    if (onOff.toUpperCase() === 'OFF') return;
    const type = APO_TYPES[rawType.toUpperCase()];
    if (!type) {
      warnings.push(`Dòng ${idx + 1}: bỏ qua loại filter "${rawType}" (JA11 không có).`);
      return;
    }
    let qv = q ? parseFloat(q) : NaN;
    if (!Number.isFinite(qv)) {
      if (slope) warnings.push(`Dòng ${idx + 1}: shelf dạng độ dốc ${slope} dB — đổi sang Q 0,71.`);
      qv = 0.71;
    }
    const g = gain ? parseFloat(gain) : 0;
    if (Math.abs(g) > 12) warnings.push(`Dòng ${idx + 1}: gain ${g} dB vượt ±12 dB — sẽ bị giới hạn.`);
    bands.push({ type, freq: parseFloat(fc), gain: g, q: qv, enabled: true });
  });
  if (bands.length === 0 && !sawPreamp) throw new AppError('err.noFilter');
  if (preamp > 0) warnings.push(`Preamp +${preamp} dB lớn hơn 0 — đặt về 0 dB (JA11 không tăng quá mức preset nhà máy).`);
  if (preamp < -24) warnings.push(`Preamp ${preamp} dB nhỏ hơn −24 dB — đặt về −24 dB.`);
  return { pregain: clampPregain(preamp), bands, warnings };
}

const OUT_TYPE: Record<FilterType, string> = { PK: 'PK', LS: 'LSC', HS: 'HSC', LP: 'LPQ', HP: 'HPQ' };

/** Xuất định dạng Equalizer APO (AutoEQ đọc được). Band tắt được ghi OFF. */
export function toApo(name: string, pregain: number, bands: Band[]): string {
  const lines = [`# ${name} — ElevenTune`, `Preamp: ${pregain.toFixed(1)} dB`];
  bands.forEach((b, i) => {
    const gain = b.type === 'LP' || b.type === 'HP' ? '' : ` Gain ${b.gain.toFixed(1)} dB`;
    lines.push(`Filter ${i + 1}: ${b.enabled ? 'ON' : 'OFF'} ${OUT_TYPE[b.type]} Fc ${Math.round(b.freq)} Hz${gain} Q ${b.q.toFixed(2)}`);
  });
  return lines.join('\n') + '\n';
}

export const JSON_FORMAT_ONE = 'eleventune-preset';
export const JSON_FORMAT_LIB = 'eleventune-presets';

export function toJson(presets: Preset[]): string {
  const strip = (p: Preset) => ({ name: p.name, description: p.description, pregain: p.pregain, bands: p.bands, createdAt: p.createdAt, updatedAt: p.updatedAt, source: p.source });
  if (presets.length === 1) return JSON.stringify({ format: JSON_FORMAT_ONE, version: 1, ...strip(presets[0]) }, null, 1);
  return JSON.stringify({ format: JSON_FORMAT_LIB, version: 1, presets: presets.map(strip) }, null, 1);
}

/** Đọc JSON ElevenTune (1 preset hoặc thư viện). Mỗi preset nhận id mới để không ghi đè preset có sẵn. */
export function parseJsonPresets(text: string): Preset[] {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new AppError('err.badJson');
  }
  const r = raw as Record<string, unknown>;
  let list: unknown[];
  if (r?.format === JSON_FORMAT_ONE) list = [r];
  else if (r?.format === JSON_FORMAT_LIB && Array.isArray(r.presets)) list = r.presets;
  else throw new AppError('err.notPreset');
  const out = list.map((p) => sanitizePreset({ ...(p as object), id: newId() })).filter((p): p is Preset => p !== null);
  if (out.length === 0) throw new AppError('err.noValid');
  return out;
}

export type ImportKind = { kind: 'json'; presets: Preset[] } | { kind: 'apo'; eq: ParsedEq };

/** Tự nhận dạng: JSON (bắt đầu bằng "{") hay văn bản AutoEQ/APO. */
export function detectAndParse(text: string): ImportKind {
  const t = text.trim();
  if (t.startsWith('{')) return { kind: 'json', presets: parseJsonPresets(t) };
  return { kind: 'apo', eq: parseApo(t) };
}

/** Tên preset từ tên file AutoEQ: "Sennheiser HD 600 ParametricEQ.txt" → "Sennheiser HD 600". */
export function nameFromFile(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/\s*(ParametricEQ|FixedBandEQ|GraphicEQ)\s*$/i, '')
    .trim()
    .slice(0, 80) || 'Preset nhập';
}
