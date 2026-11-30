# Đóng góp / Contributing

Cảm ơn bạn muốn đóng góp! Thanks for helping out!

- **Báo lỗi / Bug reports:** mở Issue, ghi phiên bản ElevenTune, phiên bản firmware (trang Thiết bị), dongle bạn dùng và các bước tái hiện.
  Nếu liên quan tới lệnh HID, bật **Cài đặt → Chế độ nhà phát triển → HID Logger**, xuất file JSON và đính kèm.
- **Pull request:** chạy `npm run check` và `npm test` trước khi gửi. Giữ thay đổi nhỏ, một việc mỗi PR.
- **Ngôn ngữ mới / New language:** thêm `src/i18n/lang/<code>.json` (chép từ `en.json`). `npm test` kiểm tra đủ khoá và tham số.

## Quy tắc an toàn (bắt buộc) / Safety rules (required)

- Không thêm chức năng flash firmware, lệnh boot/flash, hay file firmware.
- Không gửi lệnh chưa có nguồn xác minh (xem `docs/PROTOCOL_FIIO.md`). Các lệnh bị chặn trong `src/drivers/fiioJa11/frame.ts` phải giữ nguyên.
- Kẹp mọi giá trị theo `capabilities` trước khi gửi; không tự tăng âm lượng.
- Thao tác làm thiết bị khởi động lại (mic, UAC, lưu flash) phải có xác nhận của người dùng.
