/**
 * Lỗi có khoá dịch: `message` là bản tiếng Việt (log, test), giao diện hiện theo ngôn ngữ đang chọn (`app.reportError`).
 * Dùng được trong module thuần (không phụ thuộc Svelte).
 */
import vi from './lang/vi.json';

type Params = Record<string, string | number>;
export type ErrKey = Extract<keyof typeof vi, `err.${string}` | `hid.${string}`>;

export function fill(s: string, params?: Params): string {
  if (params) for (const [k, v] of Object.entries(params)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}

export class AppError extends Error {
  constructor(
    public readonly key: ErrKey,
    public readonly params?: Params,
    public readonly cause?: unknown,
  ) {
    super(fill((vi as Record<string, string>)[key] ?? key, params));
    this.name = 'AppError';
  }
}
