# Tương lai — ngoài phạm vi hiện tại

Từ 2026-11-30, ElevenTune **chỉ** hỗ trợ firmware JA11.
Các mục dưới đây được giữ lại để tham khảo nếu sau này mở rộng. **Không cài đặt gì từ đây** cho tới khi
có quyết định mới.

Kiến trúc `HidTransport` / `DspDriver` / `capabilities` vẫn giữ nguyên, nên một driver mới chỉ cần:
1. Thêm class `XxxDriver implements DspDriver` trong `src/drivers/xxx/`.
2. Thêm một nhánh trong `identify()` ở `src/drivers/registry.ts` (khớp cả VID:PID **và** product string).
3. Khai báo `capabilities` — UI tự ẩn/hiện theo đó.

## KT02H20 firmware gốc KTMicro (M8 cũ — đã bỏ)

`KtMicroRegisterDriver` cho dongle chạy firmware gốc (`31B2:xxxx`).

Nguồn tham khảo:
- **gxcreator/ktmicro-tools** — `KT_USB_PROTOCOL.md`: giao thức thanh ghi KT02H20.
- **jeromeof/devicePEQ** — `ktmicroUsbHidHandler.js` (0BSD), cấu hình `"KT02H20 HIFI Audio"`.
- **Chronosauros/contour PR #1** — JCally JM12 firmware gốc (`devices/jcally-jm12.json`).

Những gì đã biết (chỉ để ghi nhớ, chưa xác minh trong ElevenTune):
- Report ID `0x4B`, 10 byte: byte 0 = thanh ghi, byte 4 = `0x52` đọc / `0x57` ghi / `0x53` lưu, giá trị ở byte 6–9.
- Band từ thanh ghi `0x26`, 2 thanh ghi mỗi band (gain+freq, Q+type). Type: PK 0, LS 3, HS 4.
- Thanh ghi `0x24` byte 0 = công tắc EQ (3 bật / 2 tắt).
- Thanh ghi `0x3B` = global gain theo bậc 1–15 (~1,5 dB/bậc, 13 = 0 dB). Không có preamp thật.
- JM12: tần số ghi = tần số thực ×2 (thiết kế biquad ở 24 kHz cho luồng 48 kHz).
- Tự rời USB sau mỗi lần save (~0,8 s), đôi khi không quay lại cho tới khi cắm lại.
- **Nhiều hãng dùng chung VID:PID** (JM12 "KT02H20 HIFI Audio" và Kiwi Ears Allegro Mini cùng `31B2:0111`)
  → bắt buộc khớp product string.
- **Blocklist bắt buộc**: không ghi thanh ghi `0x11` và `0x66` (gây khoá nút âm lượng trên KT02H20;
  Contour: `0x66` đọc lại được nhưng không đổi mức âm).

## Khác
- Hỗ trợ các dongle FiiO khác dùng cùng khung gói tin (KA15, KA17…) — mỗi model có slot/preset riêng,
  xem `usbDeviceConfig.js` của devicePEQ.
