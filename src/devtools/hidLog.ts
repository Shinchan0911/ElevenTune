/**
 * Mô hình dữ liệu của HID Logger (M2): bản ghi, định dạng file capture, xuất TXT/Markdown.
 * Thuần TypeScript, không phụ thuộc UI. Giải mã lệnh nằm ở driver (`describe` được truyền vào).
 */

export type LogDir = 'tx' | 'rx' | 'mark';

export interface LogEntry {
  /** ms tính từ đầu phiên ghi. */
  t: number;
  dir: LogDir;
  reportId?: number;
  data?: number[];
  /** Nhãn của điểm đánh dấu (dir = 'mark'). */
  label?: string;
}

export interface CaptureDevice {
  vendorId: number;
  productId: number;
  productName: string;
}

/** Định dạng file capture dùng chung cho ElevenTune và đoạn mã bắt gói tin trên web FiiO. */
export interface CaptureFile {
  format: 'eleventune-hid-capture';
  version: 1;
  /** 'eleventune' | 'fiio-web-snippet' | ... */
  source: string;
  createdAt: string;
  device: CaptureDevice | null;
  entries: CaptureEntry[];
}

export interface CaptureEntry {
  t: number;
  dir: LogDir;
  reportId?: number;
  hex?: string;
  label?: string;
}

export const CAPTURE_FORMAT = 'eleventune-hid-capture';

export function toHex(data: ArrayLike<number>): string {
  return Array.from(data, (b) => b.toString(16).padStart(2, '0')).join(' ');
}

/** "aa 0a 00" / "aa0a00" / "AA:0A:00" → [0xaa, 0x0a, 0x00]. Ném lỗi nếu có ký tự lạ. */
export function parseHex(s: string): number[] {
  const clean = s.replace(/[\s:,-]/g, '');
  if (clean.length % 2 !== 0 || /[^0-9a-fA-F]/.test(clean)) throw new Error(`Chuỗi hex không hợp lệ: "${s.slice(0, 40)}"`);
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 2) out.push(parseInt(clean.slice(i, i + 2), 16));
  return out;
}

export function toCapture(entries: LogEntry[], source: string, device: CaptureDevice | null, now = new Date()): CaptureFile {
  return {
    format: CAPTURE_FORMAT,
    version: 1,
    source,
    createdAt: now.toISOString(),
    device,
    entries: entries.map((e) =>
      e.dir === 'mark'
        ? { t: round1(e.t), dir: 'mark', label: e.label ?? '' }
        : { t: round1(e.t), dir: e.dir, reportId: e.reportId ?? 0, hex: toHex(e.data ?? []) },
    ),
  };
}

/** Đọc file capture. Ném lỗi có thông điệp rõ ràng nếu file không đúng định dạng. */
export function parseCapture(text: string): { entries: LogEntry[]; device: CaptureDevice | null; source: string; createdAt: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('File không phải JSON hợp lệ.');
  }
  const r = raw as Partial<CaptureFile>;
  if (!r || r.format !== CAPTURE_FORMAT) throw new Error(`File không phải capture của ElevenTune (thiếu "format": "${CAPTURE_FORMAT}").`);
  if (r.version !== 1) throw new Error(`Phiên bản file capture ${String(r.version)} chưa được hỗ trợ.`);
  if (!Array.isArray(r.entries)) throw new Error('File capture thiếu danh sách "entries".');
  const entries: LogEntry[] = r.entries.map((e, i) => {
    const t = typeof e.t === 'number' && Number.isFinite(e.t) ? e.t : 0;
    if (e.dir === 'mark') return { t, dir: 'mark', label: String(e.label ?? '') };
    if (e.dir !== 'tx' && e.dir !== 'rx') throw new Error(`Bản ghi #${i + 1}: "dir" phải là tx, rx hoặc mark.`);
    try {
      return { t, dir: e.dir, reportId: Number(e.reportId ?? 0), data: parseHex(String(e.hex ?? '')) };
    } catch (err) {
      throw new Error(`Bản ghi #${i + 1}: ${(err as Error).message}`);
    }
  });
  const d = r.device;
  const device =
    d && typeof d === 'object' && typeof d.vendorId === 'number' && typeof d.productId === 'number'
      ? { vendorId: d.vendorId, productId: d.productId, productName: String(d.productName ?? '') }
      : null;
  return { entries, device, source: String(r.source ?? '?'), createdAt: String(r.createdAt ?? '') };
}

/** Mô tả ngắn của một gói (do driver cung cấp). */
export interface FrameSummary {
  /** Ví dụ "GET", "SET", "REPLY". */
  kind: string;
  /** Ví dụ "0x0B Phiên bản firmware". */
  name: string;
  /** known: lệnh đã biết · hint: có nguồn gợi ý, chưa xác minh · unknown: chưa biết · forbidden: lệnh bị cấm */
  status: 'known' | 'hint' | 'unknown' | 'forbidden';
  /** Giải mã dữ liệu, ví dụ "2.20". */
  detail?: string;
}

export type Describe = (e: LogEntry) => FrameSummary | null;

function round1(n: number) {
  return Math.round(n * 10) / 10;
}

export function fmtTime(ms: number): string {
  return `${(ms / 1000).toFixed(3)} s`;
}

function summaryText(s: FrameSummary | null): string {
  if (!s) return '';
  const flag = s.status === 'known' ? '' : s.status === 'hint' ? ' [gợi ý]' : s.status === 'forbidden' ? ' [CẤM]' : ' [CHƯA BIẾT]';
  return `${s.kind} ${s.name}${flag}${s.detail ? ` — ${s.detail}` : ''}`;
}

export function formatText(entries: LogEntry[], describe: Describe, header: string[] = []): string {
  const lines = header.map((h) => `# ${h}`);
  for (const e of entries) {
    if (e.dir === 'mark') {
      lines.push(`${fmtTime(e.t).padStart(10)}  ==== ${e.label ?? ''} ====`);
      continue;
    }
    const id = `#${(e.reportId ?? 0).toString(16).padStart(2, '0')}`;
    lines.push(`${fmtTime(e.t).padStart(10)}  ${e.dir.toUpperCase()}  ${id}  ${toHex(e.data ?? [])}   ${summaryText(describe(e))}`.trimEnd());
  }
  return lines.join('\n') + '\n';
}

/** Bảng Markdown để dán vào docs/PROTOCOL_FIIO.md. */
export function formatMarkdown(entries: LogEntry[], describe: Describe, title: string, meta: string[] = []): string {
  const out = [`### ${title}`, '', ...meta.map((m) => `- ${m}`), '', '| Thời điểm | Hướng | Report | Bytes | Giải mã |', '|---|---|---|---|---|'];
  for (const e of entries) {
    if (e.dir === 'mark') {
      out.push(`| ${fmtTime(e.t)} | **mốc** | | | **${escapeMd(e.label ?? '')}** |`);
      continue;
    }
    out.push(
      `| ${fmtTime(e.t)} | ${e.dir.toUpperCase()} | \`${(e.reportId ?? 0).toString(16).padStart(2, '0')}\` | \`${toHex(e.data ?? [])}\` | ${escapeMd(summaryText(describe(e)))} |`,
    );
  }
  return out.join('\n') + '\n';
}

function escapeMd(s: string) {
  return s.replace(/\|/g, '\\|');
}

export function captureFileName(prefix: string, ext: string, now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
  return `${prefix}-${stamp}.${ext}`;
}
