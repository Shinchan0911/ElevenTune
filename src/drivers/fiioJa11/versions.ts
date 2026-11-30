/**
 * Các phiên bản firmware JA11 đã được kiểm thử với ElevenTune / các nguồn tham khảo.
 * Chuỗi phiên bản theo định dạng `decodeFirmware()` (JA11 V2.2 trả `02 14` → "2.20").
 *
 * Thêm phiên bản mới CHỈ sau khi đã test thủ công trên thiết bị thật (xem docs/TESTING.md)
 * và ghi lại trong docs/TESTING.md.
 */
export interface TestedFirmware {
  version: string;
  label: string;
  /** Nguồn / bằng chứng kiểm thử. */
  evidence: string;
}

export const TESTED_FIRMWARE: TestedFirmware[] = [
  {
    version: '2.20',
    label: 'V2.2',
    evidence:
      'FiiO JA11 V2.2: devicePEQ capture (2026-05-03), ja11-eq (JM12 cross-flash), Contour (đo trên JA11 chính hãng, 2026-11-11).',
  },
];

export type FirmwareCheck =
  | { kind: 'tested'; firmware: TestedFirmware }
  | { kind: 'untested'; version: string }
  | { kind: 'unreadable' };

export function checkFirmware(version: string | null): FirmwareCheck {
  if (version === null) return { kind: 'unreadable' };
  const fw = TESTED_FIRMWARE.find((f) => f.version === version);
  return fw ? { kind: 'tested', firmware: fw } : { kind: 'untested', version };
}
