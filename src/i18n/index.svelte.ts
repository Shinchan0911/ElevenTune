/**
 * Đa ngôn ngữ. Mỗi ngôn ngữ là một file JSON trong ./lang/ (tên file = mã ngôn ngữ, ví dụ "ja.json"),
 * có khoá "_name" là tên hiển thị trong ô chọn ngôn ngữ. Thêm ngôn ngữ mới: chép en.json, dịch, đặt tên
 * theo mã ngôn ngữ — app tự nhận, không cần sửa code. Khoá thiếu → dùng tiếng Anh, rồi tiếng Việt.
 */
import vi from './lang/vi.json';
import { AppError } from './errors';
import { HidError } from '../transport/HidTransport';

type Raw = Record<string, string>;
export type Dict = Omit<typeof vi, '_name'>;
export type Key = keyof Dict;

const files = import.meta.glob<Raw>('./lang/*.json', { eager: true, import: 'default' });

const dicts: Record<string, Raw> = {};
for (const [path, d] of Object.entries(files)) {
  const code = /([\w-]+)\.json$/.exec(path)?.[1];
  if (code) dicts[code] = d;
}

/** Danh sách ngôn ngữ cho ô chọn (theo tên). */
export const LOCALES: { code: string; name: string }[] = Object.entries(dicts)
  .map(([code, d]) => ({ code, name: d._name ?? code }))
  .sort((a, b) => a.name.localeCompare(b.name));

const KEY = 'eleventune.locale';

function pickLocale(): string {
  try {
    const v = localStorage.getItem(KEY);
    if (v && dicts[v]) return v;
  } catch {
    /* localStorage bị chặn — dùng mặc định */
  }
  // Chưa chọn: theo ngôn ngữ hệ thống ("vi-VN" → vi, "pt-BR" → pt-BR hoặc pt), không có → tiếng Anh.
  const sys = typeof navigator !== 'undefined' ? (navigator.language ?? '') : '';
  if (dicts[sys]) return sys;
  const base = sys.split('-')[0].toLowerCase();
  return dicts[base] ? base : 'en';
}

export const i18n = $state({ locale: pickLocale() });

export function setLocale(code: string) {
  if (!dicts[code]) return;
  i18n.locale = code;
  try {
    localStorage.setItem(KEY, code);
  } catch (err) {
    console.warn('[ElevenTune] Không lưu được ngôn ngữ:', err);
  }
  document.documentElement.lang = code;
}

/** Dịch khoá; `{name}` trong chuỗi được thay bằng params.name. */
export function t(key: Key, params?: Record<string, string | number>): string {
  let s: string = dicts[i18n.locale]?.[key] ?? dicts.en?.[key] ?? (vi as Raw)[key] ?? key;
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export const _dictsForTest = dicts;

/** Thông báo lỗi theo ngôn ngữ đang chọn. */
export function errorText(err: unknown): string {
  if (err instanceof AppError) return t(err.key as Key, err.params);
  if (err instanceof HidError) {
    if (i18n.locale === 'vi') return err.message;
    return t(`hid.${err.code}` as Key, { msg: err.message });
  }
  if (err instanceof Error) return err.message;
  return t('err.unknown', { msg: String(err) });
}
