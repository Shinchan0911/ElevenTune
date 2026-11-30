/**
 * Quy đổi "Hệ số tần số PEQ".
 * UI luôn làm việc với tần số THỰC (tần số người dùng nghe thấy).
 * Máy lệch hệ số k áp PEQ ở tần số = giá trị đặt × k, nên khi gửi phải chia cho k,
 * khi đọc về phải nhân k. Driver dùng các hàm này ở M3/M4.
 */

/** Tần số thực (Hz) → giá trị gửi xuống DAC (Hz nguyên, kẹp vào [min, max] của thiết bị). */
export function toDeviceFreq(realHz: number, factor: number, min: number, max: number): number {
  const v = Math.round(realHz / factor);
  return Math.min(max, Math.max(min, v));
}

/** Giá trị đọc từ DAC → tần số thực (Hz). */
export function fromDeviceFreq(deviceHz: number, factor: number): number {
  return deviceHz * factor;
}

/** Dải tần số THỰC mà UI cho phép chọn, ứng với dải giá trị thiết bị nhận và hệ số k. */
export function realFreqRange(deviceMin: number, deviceMax: number, factor: number, audibleMax = 20000) {
  return { min: deviceMin * factor, max: Math.min(audibleMax, deviceMax * factor) };
}
