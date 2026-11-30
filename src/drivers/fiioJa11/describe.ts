/**
 * Giải mã gói tin FiiO/JA11 cho HID Logger. Chỉ ĐỌC/HIỂN THỊ — không dùng để gửi.
 * Bảng tên lệnh theo docs/PROTOCOL_FIIO.md. Lệnh không có trong bảng = "chưa biết":
 * đó chính là thứ cần tìm khi bắt gói tin từ web FiiO.
 */
import type { FrameSummary, LogEntry } from '../../devtools/hidLog';
import { decodeFirmware, decodeSampleRate, FIIO_REPORT_ID, readInt16BE } from './frame';

type Status = FrameSummary['status'];

interface CmdInfo {
  name: string;
  status: Status;
  decode?: (data: number[], kind: 'GET' | 'SET' | 'REPLY') => string | undefined;
}

const TYPE_NAMES: Record<number, string> = { 0: 'PK', 1: 'LS', 2: 'HS', 3: 'BP', 4: 'LP', 5: 'HP', 6: 'AP' };
const PRESET_NAMES: Record<number, string> = { 0: 'Vocal', 1: 'Classic', 2: 'Bass', 3: 'USER1', 4: 'EQ tắt' };
const fmtDb = (tenths: number) => `${tenths >= 0 ? '+' : ''}${(tenths / 10).toFixed(1)} dB`;

const CMDS: Record<number, CmdInfo> = {
  0x02: { name: 'Âm lượng', status: 'known', decode: (d) => (d.length >= 1 ? `${d[0]} / 60` : undefined) },
  // Lệnh cài đặt của họ FiiO (Contour, từ cấu hình FiiO Control). JA11 không có — nên gắn 'hint'.
  0x03: { name: 'Bộ lọc số (họ FiiO, JA11 không có)', status: 'hint', decode: (d) => (d.length >= 1 ? ['MIN F', 'LIN F', 'MIN S', 'LIN S', 'NOS'][d[0]] ?? `#${d[0]}` : undefined) },
  0x04: { name: 'Gain (họ FiiO, JA11 không có)', status: 'hint', decode: (d) => (d.length >= 1 ? (d[0] ? 'LOW' : 'HIGH') : undefined) },
  0x05: { name: 'Output class (họ FiiO)', status: 'hint' },
  0x06: { name: 'Đèn (họ FiiO)', status: 'hint' },
  0x07: { name: 'Cân bằng L/R (họ FiiO, JA11 không có)', status: 'hint', decode: (d) => (d.length >= 2 ? `L −${d[0]} · R −${d[1]}` : undefined) },
  0x0c: { name: 'Số bậc âm lượng (họ FiiO)', status: 'hint' },
  0x09: { name: 'Tần số mẫu', status: 'known', decode: (d) => decodeSampleRate(new Uint8Array(d)) ?? undefined },
  0x0b: { name: 'Phiên bản firmware', status: 'known', decode: (d) => decodeFirmware(new Uint8Array(d)) ?? undefined },
  // ircama gọi 0x11 là "DAC filter"; họ FiiO dùng 0x11 cho ngôn ngữ màn hình.
  0x11: { name: 'Ngôn ngữ (họ FiiO) / "DAC filter" theo ja11-config?', status: 'hint', decode: (d) => (d.length >= 1 ? `#${d[0]}` : undefined) },
  0x12: { name: 'Mic', status: 'known', decode: (d) => (d.length >= 1 ? (d[0] ? 'bật' : 'tắt') : undefined) },
  0x15: {
    name: 'Band PEQ',
    status: 'known',
    decode: (d, kind) => {
      if (kind === 'GET') return d.length >= 1 ? `band ${d[0]}` : undefined;
      if (d.length < 8) return undefined;
      const gain = readInt16BE(d[1], d[2]);
      const freq = (d[3] << 8) | d[4];
      const q = ((d[5] << 8) | d[6]) / 100;
      return `band ${d[0]}: ${fmtDb(gain)} · ${freq} Hz · Q ${q.toFixed(2)} · ${TYPE_NAMES[d[7]] ?? `type ${d[7]}`}`;
    },
  },
  0x16: { name: 'Preset', status: 'known', decode: (d) => (d.length >= 1 ? `${d[0]} (${PRESET_NAMES[d[0]] ?? '?'})` : undefined) },
  0x17: {
    name: 'Pregain',
    status: 'known',
    decode: (d) => {
      if (d.length < 2) return undefined;
      const reg = readInt16BE(d[0], d[1]);
      return `thanh ghi ${fmtDb(reg)} → thực ${fmtDb(reg - 120)}`;
    },
  },
  0x18: { name: 'Số band', status: 'known', decode: (d) => (d.length >= 1 ? `${d[0]}` : undefined) },
  0x19: { name: 'LƯU VÀO FLASH', status: 'known', decode: (d) => (d.length >= 1 ? `slot ${d[0]}` : undefined) },
  0x1a: { name: 'Công tắc EQ (JA11 không trả lời)', status: 'hint' },
  0x1b: { name: 'Reset (không tác dụng trên JA11)', status: 'forbidden' },
  0x1c: { name: 'Reset all?', status: 'forbidden' },
  0x1d: { name: 'Amp mode?', status: 'hint' },
  0x1e: { name: 'Cân bằng kênh?', status: 'hint' },
  0x20: { name: 'Chế độ UAC', status: 'known', decode: (d) => (d.length >= 1 ? (d[0] ? 'UAC 2.0' : 'UAC 1.0') : undefined) },
  0x21: { name: 'Khôi phục gốc / save v2 (mâu thuẫn)', status: 'forbidden' },
  0x30: { name: 'Tên slot', status: 'hint' },
  0x32: { name: 'DRE (họ FiiO)', status: 'hint' },
};

/** Mô tả 1 bản ghi. Trả null nếu không phải gói FiiO (ví dụ report khác). */
export function describeFiioEntry(e: LogEntry): FrameSummary | null {
  if (e.dir === 'mark' || !e.data) return null;
  if (e.reportId !== undefined && e.reportId !== FIIO_REPORT_ID) {
    // Report khác trên cùng interface (0x01 consumer, 0x4B thanh ghi KTMicro, 0x54 bootloader).
    const id = e.reportId;
    if (id === 0x54) return { kind: 'REPORT', name: '0x54 mở khoá bootloader', status: 'forbidden' };
    if (id === 0x4b) return { kind: 'REPORT', name: '0x4B thanh ghi KTMicro', status: 'unknown' };
    return { kind: 'REPORT', name: `0x${id.toString(16).padStart(2, '0')}`, status: 'unknown' };
  }
  let d = e.data;
  if (d.length >= 3 && d[0] === FIIO_REPORT_ID && (d[1] === 0xaa || d[1] === 0xbb)) d = d.slice(1);
  if (d.length < 7) return { kind: '?', name: 'gói ngắn', status: 'unknown' };

  let kind: 'GET' | 'SET' | 'REPLY';
  if (d[0] === 0xaa && d[1] === 0x0a) kind = 'SET';
  else if (d[0] === 0xbb && d[1] === 0x0b) kind = e.dir === 'tx' ? 'GET' : 'REPLY';
  else return { kind: '?', name: 'không phải khung FiiO', status: 'unknown' };

  const cmd = d[4];
  const len = d[5];
  const payload = d.slice(6, 6 + len);
  const info = CMDS[cmd];
  const hexCmd = `0x${cmd.toString(16).toUpperCase().padStart(2, '0')}`;
  if (!info) return { kind, name: hexCmd, status: 'unknown', detail: payload.length ? `data ${payload.map((b) => b.toString(16).padStart(2, '0')).join(' ')}` : undefined };
  let detail: string | undefined;
  try {
    detail = info.decode?.(payload, kind);
  } catch {
    detail = undefined;
  }
  return { kind, name: `${hexCmd} ${info.name}`, status: info.status, detail };
}
