# ElevenTune

**English below ↓**

App Windows điều khiển dongle USB-C chạy firmware JA11: EQ 5 band, AutoEQ, EQ theo sở thích, âm lượng, mic, UAC.
Tương thích firmware FiiO JA11 (USB `2972:0102`) — gồm JA11 chính hãng và dongle KT02H20 đã cross-flash firmware JA11.

> Dự án độc lập, không liên kết với FiiO/JadeAudio. ElevenTune **không** flash firmware, không kèm file firmware hay công cụ flash.

![Equalizer](docs/images/eq.png)

<table>
  <tr>
    <td><img src="docs/images/autoeq.png" alt="AutoEQ"></td>
    <td><img src="docs/images/presets.png" alt="Preset"></td>
  </tr>
  <tr>
    <td align="center"><b>AutoEQ</b> — kho AutoEq, mục tiêu Harman / tai nghe khác</td>
    <td align="center"><b>Preset</b> — lưu, nhập, chia sẻ, đổi nhanh từ khay</td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/images/device.png" alt="Thiết bị"></td>
  </tr>
  <tr>
    <td colspan="2" align="center"><b>Thiết bị</b> — âm lượng phần cứng, mic, UAC, thông tin firmware</td>
  </tr>
</table>

## Tải về

Vào mục [**Releases**](../../releases) → tải `ElevenTune_x.y.z_x64-setup.exe` → chạy để cài.

- Cần Windows 10/11 64-bit (WebView2 có sẵn trên Windows 11; Windows 10 bộ cài tự tải nếu thiếu).
- Bộ cài chưa được ký số nên Windows SmartScreen có thể cảnh báo "Windows protected your PC" → bấm **More info → Run anyway**.

## Tính năng

- **Equalizer:** 5 band PEQ (Peak, Low/High shelf, Low/High pass), kéo trên đồ thị, hoàn tác/làm lại, so sánh A/B, tự chống méo.
  Chỉnh là nghe ngay (RAM); bấm **Lưu vào DAC** để giữ khi rút dongle.
- **Preset:** lưu, nhập file AutoEQ / Equalizer APO / JSON, chia sẻ bằng mã, đổi nhanh từ menu khay (chuột phải biểu tượng).
- **AutoEQ:** chọn tai nghe trong kho [AutoEq](https://github.com/jaakkopasanen/AutoEq) (~8.800 bản đo) hoặc file CSV của bạn,
  chọn mục tiêu (Harman, Diffuse field…, hay một tai nghe khác), tinh chỉnh bass/treble/độ nghiêng… → 5 band PEQ.
- **EQ theo sở thích:** nghe A/B 9 lượt, app tạo EQ hợp tai bạn.
- **Thiết bị:** âm lượng phần cứng, mic, chế độ UAC 1.0/2.0, thông tin firmware; tự đồng bộ với DAC.
- **Đang phát:** bài đang phát trên máy (Spotify, Apple Music, YouTube…), nút điều khiển, vạch mức âm L/R.
- Khởi động cùng Windows (ẩn ở khay hoặc hiện cửa sổ), thu xuống khay, chỉ chạy một bản. Thoát app → DAC trở lại EQ lúc mở app.
- Tiếng Việt / English (thêm ngôn ngữ: xem bên dưới).

## An toàn

- Không bao giờ flash firmware, không gửi lệnh boot/flash.
- Không tự tăng âm lượng. Mọi giá trị được kẹp theo giới hạn của thiết bị trước khi gửi.
- Đổi mic/UAC luôn hỏi xác nhận. Firmware chưa kiểm thử → chế độ chỉ đọc.
- Thiết bị không chạy firmware JA11 → không gửi lệnh nào.

## Build từ mã nguồn

Cần Node 22+, Rust stable, Visual Studio Build Tools (C++), WebView2.

```powershell
npm install
npm run tauri dev      # chạy bản phát triển
npm run tauri build    # tạo bộ cài: src-tauri/target/release/bundle/nsis/
npm run check          # kiểm tra kiểu
npm test               # test TypeScript
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

Không có dongle: chạy `npm run dev`, mở http://localhost:5173 rồi gõ `__etMock()` trong console để dùng thiết bị mô phỏng (chỉ có ở bản dev).

### Cấu trúc

```
src/
  transport/  HID: Tauri (desktop) / WebHID (web)
  drivers/    driver JA11 (khung lệnh, mã hoá EQ), thiết bị mô phỏng
  dsp/        biquad, đáp tần, AutoEQ, A/B theo sở thích
  presets/    định dạng, lưu trữ, chia sẻ
  i18n/lang/  file ngôn ngữ JSON
  ui/         trạng thái + giao diện Svelte 5
src-tauri/    Rust: hidapi, khay, khởi động cùng Windows, Windows Media / WASAPI
docs/         giao thức JA11, hướng dẫn test
```

### Thêm ngôn ngữ

Chép `src/i18n/lang/en.json` thành `<mã>.json` (ví dụ `ja.json`), sửa `"_name"` và dịch các chuỗi, giữ nguyên `{tham_số}`.
App tự nhận ngôn ngữ mới. `npm test` kiểm tra đủ khoá.

## Giấy phép và ghi công

Mã nguồn ElevenTune: [MIT](LICENSE). Mã và tài liệu bên thứ ba: xem [NOTICE](NOTICE).

- Giao thức dựa trên [devicePEQ](https://github.com/jeromeof/devicePEQ) (0BSD); tham khảo [ja11-eq](https://github.com/faxesystem/ja11-eq),
  [ja11-config](https://github.com/Ircama/ja11-config), [Contour](https://github.com/Chronosauros/contour).
- Dữ liệu AutoEQ tải trực tiếp từ dự án [AutoEq](https://github.com/jaakkopasanen/AutoEq) (MIT) khi bạn dùng công cụ; app không kèm dữ liệu đo.
  Số đo thuộc về người đo (oratory1990, crinacle, Rtings…).
- Bài mẫu công cụ A/B: "Funkorama" — Kevin MacLeod ([incompetech.com](https://incompetech.com)), CC BY 4.0, phát trực tuyến.

"FiiO", "JadeAudio", "JA11", "KTMicro" là nhãn hiệu của chủ sở hữu tương ứng, chỉ nhắc tới để mô tả khả năng tương thích.

---

## English

Windows app for USB-C dongles running JA11 firmware: 5-band EQ, AutoEQ, preference-based A/B tuning, volume, mic and UAC.
Compatible with FiiO JA11 firmware (USB `2972:0102`), including genuine JA11 and KT02H20 dongles cross-flashed with JA11 firmware.

> Independent project, not affiliated with FiiO/JadeAudio. ElevenTune **never** flashes firmware and ships no firmware or flashing tools.

**Download:** grab `ElevenTune_x.y.z_x64-setup.exe` from [Releases](../../releases). The installer is not code-signed yet, so SmartScreen may warn you —
click **More info → Run anyway**.

**Features:** 5-band PEQ with graph editing, undo/redo, A/B and clip protection · presets (AutoEQ / Equalizer APO / JSON import, share codes,
tray quick switch) · AutoEQ from ~8,800 AutoEq measurements or your own CSV, with Harman/Diffuse-field/any-headphone targets ·
A/B preference tuning · hardware volume, mic, UAC mode · now-playing card with L/R meter · start with Windows, tray, single instance ·
Vietnamese and English UI.

**Build:** see the commands above (Node 22+, Rust stable, VS Build Tools, WebView2). **Add a language:** copy
`src/i18n/lang/en.json` to `<code>.json`, set `"_name"`, translate, keep `{placeholders}`.

**License:** [MIT](LICENSE). Third-party notices: [NOTICE](NOTICE).
