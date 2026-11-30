# Giao thức HID FiiO / JadeAudio JA11 (KT02H20 chạy firmware JA11)

> Tài liệu này tổng hợp từ các nguồn tham khảo. **Không có byte lệnh nào tự bịa.**
> Mỗi lệnh ghi rõ nguồn và trạng thái:
>
> - **[biết lệnh]** — có trong devicePEQ / ja11-eq và/hoặc đã được kiểm chứng trên JA11 thật bởi một nguồn.
> - **[gợi ý]** — một nguồn có nêu lệnh nhưng **chưa** có bằng chứng chạy đúng trên JA11
>   (ví dụ lệnh của dòng FiiO khác, hoặc các nguồn mâu thuẫn). Coi như [xác minh].
> - **[xác minh]** — chưa biết lệnh. Phải bắt gói tin (HID Logger, M2) trước khi cài.
>
> Cập nhật lần cuối: 2026-11-30. Phạm vi: chỉ firmware JA11.

## 0. Nguồn

| Viết tắt | Nguồn | Giấy phép | Ghi chú |
|---|---|---|---|
| **dPEQ** | jeromeof/devicePEQ — `devicePEQ/fiioUsbHidHandler.js`, `usbDeviceConfig.js`, `peqConstraintsConfig.json`, `tests/captures/fiio_jadeaudio_ja11.json` | 0BSD | Có capture JA11 thật (2026-05-03). |
| **ja11eq** | faxesystem/ja11-eq — README + `lib/fiioUsbHidHandler.js` | 0BSD | JM12 cross-flash JA11 V2.2. Sửa: await save; EQ off = preset 4. |
| **ircama** | Ircama/ja11-config — `ja11-config-tui.c/.h`, README | EUPL-1.2 | Chỉ ĐỌC để tham khảo, **không port** (khác giấy phép, có phần boot/flash). |
| **contour** | Chronosauros/contour — `devices/fiio-ja11.json`, `core/native/FiioCodec.kt`, `DacSettings.kt`, `DacWrite.kt` (nhánh main) | Apache-2.0 | Đo đạc trên JA11 thật (FW 2.20), có cả đo âm học. Nguồn mạnh nhất cho phần cài đặt. |

## 1. Nhận diện thiết bị

| Trường | Giá trị | Nguồn |
|---|---|---|
| VID:PID | `2972:0102` (UAC 2.0) · **`2972:0101` khi ở chế độ UAC 1.0** | dPEQ, ircama, contour · `0101`: thấy trên thiết bị thật 2026-11-30 sau khi ghi `0x20 ← 0` |
| Product string | `JadeAudio JA11` (khớp **chính xác**) | dPEQ, contour |
| HID interface | 2 (trên JA11 thật) | contour |
| Report ID dùng cho giao thức FiiO | **`0x02`**, 20 byte dữ liệu | dPEQ (`reportId: 2`), ircama, contour |
| Các report khác trên interface | `0x01` (consumer control), `0x4B` (thanh ghi KTMicro, 10 byte — **không ghi**), `0x54` (mở khoá bootloader — **CẤM gửi**) | contour |
| bcdDevice | `0x0200`/`0x0220` với FW 2.2 | contour |

Phạm vi: ElevenTune **chỉ** hỗ trợ đúng `2972:0102` + `JadeAudio JA11`.
Firmware gốc KTMicro (`31B2:xxxx`) không được hỗ trợ và không nhận lệnh nào — ghi chú cho tương lai ở `docs/FUTURE.md`.

## 2. Khung gói tin (frame)

Mọi lệnh (kể cả lệnh đọc) gửi bằng **output report** ID `0x02`. Trả lời về bằng **input report** ID `0x02`.

```
SET (ghi):  AA 0A 00 SEQ  CMD LEN  DATA[LEN]  CRC  EE
GET (đọc):  BB 0B 00 SEQ  CMD 00   00              EE      (đọc có tham số: BB 0B 00 00 CMD 01 IDX 00 EE)
REPLY:      BB 0B 00 SEQ  CMD LEN  DATA[LEN]  CRC  EE      (+ phần đệm rác tới 20 byte)
```

- `SEQ` và `CRC`: devicePEQ và Contour (đầu đọc trên Mac) gửi **SEQ = 0, CRC = 0** và JA11 vẫn trả lời. [biết lệnh]
- CRC của reply = **CRC-8/MAXIM** (poly 0x31 phản xạ → 0x8C, init 0) trên các byte từ `SEQ` tới byte dữ liệu cuối
  (không gồm `BB 0B`). ElevenTune đã kiểm lại trên 4 reply thật (firmware `b6`, band `cc`, count `94`, pregain `54`) — xem `frame.test.ts`. Reply đầu tiên sau thời gian rỗi có thể mang CRC cũ → **không bắt buộc CRC đúng** khi parse. (contour)
- Web app FiiO chính thức tính CRC trên cả header khi gửi (contour). Ta không cần — gửi CRC = 0.
- Phần đuôi sau `EE` có thể chứa byte rác khác 0 → parse theo `LEN`, không yêu cầu đệm bằng 0. (contour)
- WebHID đã tách report ID ra khỏi `event.data`; hidapi (bản Tauri) trả byte report ID ở đầu buffer → transport phải bỏ đi. (ircama)
- **Nhịp lệnh**: FiiO Control cấu hình `deviceCommandInterval = 200 ms` cho JA11 (contour). devicePEQ chèn 100 ms quanh
  bước đặt số band và trước save. → *Câu hỏi mở*: throttle 30 ms khi kéo đồ thị có an toàn với JA11 không — cần đo (M4).

## 3. Bảng lệnh

### 3.1 EQ / PEQ — [biết lệnh]

| CMD | Tên | Ghi (SET) | Đọc (GET) → reply DATA | Nguồn |
|---|---|---|---|---|
| `0x15` | Band PEQ | `LEN=8`: `idx, gainHi, gainLo, freqHi, freqLo, qHi, qLo, type` | `BB 0B 00 00 15 01 idx 00 EE` → 8 byte như khi ghi | dPEQ, ircama, contour (capture) |
| `0x16` | Chọn preset / slot | `LEN=1`: `slot` | `BB 0B 00 00 16 00 00 EE` → `slot` | dPEQ, ja11eq, contour |
| `0x17` | Pregain (global gain) | `LEN=2`: `gainHi, gainLo` (xem §4) | `... 17 00 ...` → 2 byte | dPEQ, contour (đo âm học) |
| `0x18` | Số band PEQ | `LEN=1`: `count` (= 5) | `... 18 00 ...` → `count` | dPEQ, contour (đọc ra 5) |
| `0x19` | **Lưu vào flash** | `LEN=1`: `slot` (3 = USER1, 4 = khởi động với EQ tắt) | reply `19` có 1 byte `slot` | dPEQ, ja11eq, contour |

Bằng chứng capture thật (dPEQ, JA11): reply band 0 = `BB 0B 00 00 15 08 00 FF D8 00 FA 01 F4 00 CC EE`
→ band 0, gain `0xFFD8` = −40 → −4.0 dB, freq `0x00FA` = 250 Hz, Q `0x01F4` = 500 → 5.00, type 0 (PK).

**Preset (`0x16`) trên JA11** (ja11eq, contour, FiiO Control 4.6.2):

| ID | Tên | Ghi được? |
|---|---|---|
| 0 | Vocal | không (preset nhà máy, đọc được band) |
| 1 | Classic | không |
| 2 | Bass | không |
| 3 | USER1 | **có — slot custom duy nhất** |
| 4 | Close EQ (EQ tắt) | — (bypass) |

- **Bật/tắt EQ** = chọn preset: tắt = `16 ← 4`; bật = chọn lại preset trước đó. JA11 **không** có lệnh EQ switch
  riêng (`0x1A` không trả lời). devicePEQ gốc dùng `maxFilters` (=5) làm "off" → **SAI**, ja11eq sửa thành 4.
- Chọn preset bằng `0x16` mà không save thì chỉ giữ tới khi rút dongle (ja11eq, contour run 10).
- Đọc band luôn đọc **bank đang chạy** — không đọc được bank không active (contour). Muốn xem preset nhà máy → chọn nó rồi đọc.

**Lưu (`0x19`)**:
- `AA 0A 00 00 19 01 03 00 EE` ghi USER1 vào flash và đặt làm preset khởi động; slot 4 = khởi động với EQ tắt.
- Sau SAVE, JA11 **rời USB ~2,3 s rồi tự quay lại** (`disconnectOnSave`). → Phải `await sendReport` của lệnh save
  trước khi đóng thiết bị (lỗi devicePEQ gốc, ja11eq sửa). Sau đó kết nối lại, đọc lại và so sánh (verify).
- Đang ở "EQ off" mà bấm Lưu → save slot 4, không ghi band (ja11eq).
- Ghi band vào RAM là áp dụng ngay (nghe thấy liền) — không cần lệnh "apply" riêng.

**Mâu thuẫn giữa các nguồn về `0x18`**: ircama gọi `0x18` là "APPLY" và gửi `18 01 01` (giá trị 1).
devicePEQ và contour coi `0x18` là **số band**, JA11 đọc ra 5. Gửi `18 ← 1` có thể đặt số band = 1.
→ ElevenTune theo devicePEQ/contour: chỉ gửi `18 ← 5`. Không bao giờ gửi `18 ← 1`.

**Lệnh đã thử, KHÔNG dùng**:
- `0x1B` reset: không có tác dụng trên JA11 (ja11eq).
- `0x1A` EQ switch, `0x30` tên slot: JA11 không trả lời (contour).
- `0x21`: FiiO gọi là RESET_TO_FACTORY; devicePEQ gọi là `PEQ_SAVE_V2` → **mâu thuẫn, nguy hiểm, cấm gửi**.
  FiiO Control không có factory reset cho JA11 (contour).

### 3.2 Thông tin thiết bị — [biết lệnh]

| CMD | Tên | Reply DATA | Nguồn |
|---|---|---|---|
| `0x0B` | Phiên bản firmware | JA11: `LEN=2`: `major, minor` → `02 14` = **2.20**. (Model FiiO khác: `LEN=3` major, minor, patch, không CRC.) | contour (JA11 thật: `bb 0b 00 00 0b 02 02 14 b6 ee`), dPEQ (hằng số) |
| `0x09` | Tần số mẫu đang phát (chỉ đọc) | 1 byte chỉ số: 0=32k, 1=44.1k, 2=48k, 3=88.2k, 4=96k, 5=176.4k, 6=192k, 7=352.8k, 8=384k, 9=705.6k, 10=768k, 11–14=DSD64…DSD512 | contour (JA11 đọc ra 7) |

Tên thiết bị, VID:PID lấy từ USB descriptor (WebHID `productName`, `vendorId`, `productId`).

### 3.3 Cài đặt thiết bị

> **Tra cứu 2026-11-30 (thay cho việc bắt gói tin):**
> - Cấu hình của chính app **FiiO Control 4.6.2** (Android) cho JA11 FW 2.20 (`sc_config_default.db`, device_type 109,
>   command builder 61442 "KT02H2X", Contour đọc ra) chỉ liệt kê: **âm lượng `0x02` (0–60), mic `0x12`, UAC `0x20`**,
>   và đọc tần số mẫu `0x09`. Không có bộ lọc số, gain, cân bằng, giới hạn âm lượng, gain mic hay khôi phục gốc.
> - Trang bán hàng chính thức cũng nói app Android cho JA11 có: preset, chia sẻ PEQ, **chuyển UAC**, **chỉnh âm lượng chi tiết hơn**.
> - **Web FiiO Control** (bản JS devicePEQ lưu, `fiio-js-capture/index.js`, commit 2026-11-27) **chỉ có EQ**: preset, PEQ,
>   global gain, lưu vào thiết bị, chia sẻ cloud, cập nhật firmware. **Không có trang cài đặt thiết bị** → bắt gói tin trên web
>   KHÔNG tìm được lệnh cài đặt nào.
> - Kết luận: các tính năng "[xác minh]" còn lại (bộ lọc số, gain, cân bằng, giới hạn âm lượng, gain mic, khôi phục gốc)
>   **chính FiiO cũng không cung cấp cho JA11** → coi là **không có trên JA11**, không cần bắt gói tin. Feature parity với
>   FiiO Control không đòi hỏi chúng.

| CMD | Tính năng | Định dạng | Trạng thái | Nguồn / ghi chú |
|---|---|---|---|---|
| `0x02` | Âm lượng phần cứng | 1 byte, **0–60**; ~1,02 dB/bậc | **[biết lệnh]** — contour ghi/đọc lại trên JA11 thật (60→59→60), không rớt USB, ~1,1 s/lệnh | FiiO đánh dấu `adjust_reboot_tip` nhưng không thấy reboot. **Quy tắc ElevenTune: không bao giờ tự tăng.** |
| `0x12` | Mic in-line bật/tắt (xem ghi chú "chế độ có cổng micro" bên dưới) | 1 byte 0/1 | **[biết lệnh]** — contour ghi/đọc lại trên JA11 | **Mỗi lần ghi, thiết bị re-enumerate** (~2,4 s) → phải kết nối lại rồi đọc. |
| `0x20` | Chế độ UAC | 1 byte: 0 = UAC 1.0, 1 = UAC 2.0 | **Đọc: [biết lệnh]**. **Ghi 2.0 → 1.0: [đã thấy trên thiết bị thật, 2026-11-30]** — dongle khởi động lại và **đổi PID `0x0102` → `0x0101`** (tên vẫn "JadeAudio JA11"; report descriptor giống hệt, report `0x02` vào/ra 20 byte). **Ghi 1.0 → 2.0: đã thấy trên thiết bị thật** (PID về `0x0102`) → UAC ghi = **[biết lệnh]** — FiiO Control khai báo `writeCommand 0x20` cho JA11 (cùng mẫu 1 byte với họ FiiO); Contour chỉ đọc, chưa ai ghi trên JA11 | Ghi sẽ làm thiết bị re-enumerate. Cần hộp thoại xác nhận + test thật ở M6 (đổi rồi đổi lại). |
| `0x07` | Cân bằng L/R | 2 byte: `left_atten, right_atten` | **Không có trên JA11** (FiiO Control không liệt kê). Họ FiiO khác (Melody, Tiny A, KA15) dùng lệnh này. | |
| `0x03` | Bộ lọc số DAC | 1 byte 0–4 (MIN F, LIN F, MIN S, LIN S, NOS) | **Không có trên JA11**. Đây là lệnh filter của họ FiiO (Melody, KA15). | |
| `0x11` | — | — | **Không dùng.** ircama gọi là "DAC filter (Savitech cmd, adapted)", nhưng trong bảng lệnh họ FiiO `0x11` là **ngôn ngữ màn hình** → nhiều khả năng ircama đoán sai. | |
| `0x04` / `0x05` | Gain High/Low · Output Class AB/H | 1 byte | **Không có trên JA11** (họ FiiO khác). ircama `0x1D` amp mode cũng không có nguồn. | ircama đoán gain trùng `0x19` (= SAVE) → **tuyệt đối không dùng**. |
| `0x0C` | Số bậc âm lượng 60/120 | 1 byte | **Không có trên JA11** (Contour: JA11 không có hàng VOLUME STEPS). | |
| — | Giới hạn âm lượng tối đa | — | **Không có** — không nguồn nào, FiiO Control không có. | ElevenTune có thể làm giới hạn **phía app** (không cho kéo âm lượng quá trần) ở M6b. |
| — | Gain mic | — | **Không có** — FiiO Control chỉ có bật/tắt mic. | |
| `0x21` | Khôi phục cài đặt gốc | — | **Không có trên JA11 + CẤM** (§3.1) | FiiO Control không có reset cho JA11. |

**Chế độ có cổng micro — đã thấy trên dongle thật (2026-11-30):** khi mic bật và dongle tạo cổng micro (Windows có
"Microphone (… JadeAudio JA11)"), dongle đổi cấu hình USB: cổng HID chuyển từ interface **2 → 3**, xuất hiện serial
`2020-02-20-0000-0000-0000`, VID:PID và report descriptor giữ nguyên. Lần đầu gặp cấu hình này, firmware **vẫn thực hiện lệnh SET nhưng
KHÔNG trả lời lệnh GET nào** (thử `0x0B`, `0x16`: ghi đủ 21 byte, không có input report). Trạng thái được nhớ qua khi rút tai nghe
và khi cắm lại dongle. **Khôi phục đã kiểm chứng:** gửi `SET 0x12 ← 0` (không chờ trả lời) → dongle khởi động lại về interface 2,
không còn cổng micro, trả lời bình thường. Với tai nghe 2 vạch (không có mic) bật/tắt mic chạy bình thường (người dùng báo).
Chưa rõ vì sao lúc đầu dongle ở "mic bật" mà vẫn ở interface 2 — có thể cổng micro chỉ được tạo khi thấy mic lúc bật.
**Cập nhật cùng ngày:** sau khi khôi phục rồi bật mic lại với tai nghe có mic, dongle ở ĐÚNG cấu hình interface 3 + serial
+ micro nhưng **trả lời bình thường** (GET `0x0B` → 2.20, `0x16` → 3, trong 3 ms). → Việc "không trả lời" là **lúc có lúc không**,
chưa rõ điều kiện (nghi: lần đầu Windows tạo thiết bị mới "2- JadeAudio JA11", hoặc thứ tự cắm tai nghe/bật mic). App giữ thẻ khôi phục làm dự phòng.
**Cách thoát người dùng kiểm chứng (2026-11-30):** rút dongle, **chờ khoảng 5 giây**, cắm lại → dongle nhận lại bình thường.
Nghi dongle bị đơ và cần xả điện hẳn (cắm lại ngay thì có thể vẫn kẹt; trước đó tưởng phải lật đầu cắm USB-C — nhiều khả năng chỉ do
rút đủ lâu). ElevenTune chỉ hiện cảnh báo hướng dẫn cách này, không gửi lệnh ghi nào khi dongle không trả lời.
Công cụ chẩn đoán (Rust, `src-tauri/examples/`): `hidall`, `hidinfo` (chỉ đọc), `hidprobe` (2 lệnh GET), `hidmicoff` (1 lệnh SET tắt mic).

Bảng lệnh cài đặt của **cả họ FiiO** (Contour, từ cấu hình FiiO Control; chỉ để tham khảo, phần lớn không áp dụng cho JA11):
`0x02` âm lượng · `0x03` filter · `0x04` gain · `0x05` output class · `0x06` đèn · `0x07` cân bằng · `0x0C` số bậc âm lượng ·
`0x0D` nút bấm · `0x0E` độ sáng · `0x0F` tắt màn hình · `0x10` xoay · `0x11` ngôn ngữ · `0x12` mic · `0x20` UAC · `0x21` reset gốc · `0x32` DRE.

### 3.4 CẤM tuyệt đối (quy tắc an toàn)

- Report `0x54` (mở khoá bootloader), lệnh `updateBeforeReset` của web FiiO (ircama dùng để vào boot mode) —
  ElevenTune **không bao giờ** gửi, không chứa file firmware.
- Report `0x4B` trên JA11 (thanh ghi KTMicro thô) — driver FiiO không gửi.
- `0x19` với mục đích khác ngoài "Lưu vào DAC".
- `0x21`, `0x1B`, `0x18 ← 1`.

## 4. Mã hoá giá trị

| Trường | Mã hoá | Nguồn |
|---|---|---|
| Gain band | `round(dB × 10)`, int16 có dấu bù 2, **big-endian** | dPEQ, ircama, contour |
| Tần số | Hz nguyên, uint16 **big-endian**. Firmware JA11 dùng tần số thực (×1.0). | dPEQ, contour |
| Q | `round(Q × 100)`, uint16 **big-endian** | dPEQ, ircama, contour |
| Type | 0 = PK, 1 = Low shelf, 2 = High shelf. contour: 4 = LP, 5 = HP chạy đúng trên JA11 (ngoài FiiO Control); 3 = BP, 6 = AP phát phẳng → không dùng | dPEQ, contour |
| Pregain `0x17` | `round(dB × 10)` int16 có dấu, **big-endian** (byte cao trước) | dPEQ; contour ghi/đọc lại −12, −11.9, 0, +12 trên JA11 thật |

**Mâu thuẫn pregain**: ircama dùng `dB × 2560` little-endian. Với giá trị dương < 25,6 dB hai cách cho **cùng byte**
(vì 2560 = 256 × 10: byte thứ 2 = dB×10), nhưng với số **âm** thì khác hẳn (−3 dB: dPEQ `FF E2`, ircama `00 E2`).
contour đã ghi −12 dB theo cách dPEQ và đọc lại đúng, đo âm học khớp → ElevenTune dùng cách **dPEQ**.

**Ý nghĩa âm học của pregain (contour đo, ja11eq nghe)**: firmware tự giảm USER1 **12 dB** để chừa headroom.
Thanh ghi = pregain mong muốn + 12 dB:

| Thanh ghi `0x17` | Mức nghe thực (so với Close EQ) |
|---|---|
| +12.0 | 0 dB (bằng preset nhà máy) |
| 0.0 | −12 dB |
| −12.0 | −24 dB |

→ Driver ElevenTune hiển thị **pregain thực** (−24…0 dB), driver tự cộng 12 khi gửi và trừ 12 khi đọc.
Bước 0.1 dB được firmware nhận và đọc lại đúng (contour: −11.9). Làm tròn **xuống** (nhỏ hơn, không bao giờ to hơn).

**Q thực tế**: trên JA11 Q nghe được = Q thanh ghi cho cả peak lẫn shelf (contour đo, `peakQScale = shelfQScale = 1.0`).
Bù Q theo gain của devicePEQ (`rbjGain`) **không** áp dụng cho JA11.

**Mô phỏng đáp tần**: DSP JA11 tính biquad ở **~192 kHz** bất kể tần số luồng (contour: mô hình 48 kHz lệch
0,5–1 dB trên 6 kHz; mô hình 192 kHz khớp ±0,04 dB). → đồ thị ElevenTune dùng fs = 192000 cho JA11.

## 5. Trình tự chuẩn

**Đọc (pull)** — theo dPEQ + contour:
1. GET `0x16` → slot đang chạy (4 = EQ tắt).
2. GET `0x18` → số band (5).
3. GET `0x17` → pregain.
4. GET `0x15` idx 0…count−1 → từng band.
5. (contour) GET `0x16` lần nữa → nếu khác bước 1 thì kết quả không nhất quán, đọc lại.

**Ghi USER1 + lưu** — theo dPEQ + ja11eq:
1. Nếu slot ≠ 3: SET `0x16 ← 3`.
2. SET `0x17` pregain (đã +12).
3. SET `0x18 ← 5`, chờ ~100 ms.
4. SET `0x15` × 5 (band tắt → gửi gain 0).
5. Chờ ~100 ms, SET `0x19 ← 3` và **await** xong.
6. Thiết bị rời USB ~2,3 s, quay lại → kết nối lại → pull → so sánh từng thanh ghi; lệch → báo lỗi.

**Kéo đồ thị realtime**: chỉ SET `0x15` (và `0x17`), không bao giờ `0x19`.

## 6. Việc cần bắt gói tin (M2 — HID Logger)

> **Cập nhật 2026-11-30:** sau khi tra cứu (§3.3), **không còn tính năng nào bắt buộc phải bắt gói tin.**
> Danh sách dưới đây giữ lại để tham khảo. Thứ duy nhất còn chưa chứng minh là **ghi UAC `0x20`** — sẽ test trực tiếp
> trên thiết bị ở M6 (đổi rồi đổi lại, có xác nhận), vì web FiiO không có chức năng này và app Android khó bắt gói.

Thứ tự ưu tiên khi người dùng bắt gói tin từ **web FiiO Control (fiiocontrol.fiio.com)** hoặc app Android:

1. Đổi UAC 1.0 ↔ 2.0 (`0x20` ghi) — xác nhận byte và hành vi re-enumerate.
2. Bộ lọc số DAC — có trên JA11 không, CMD nào (`0x11`? `0x03`?).
3. Cân bằng L/R — có không, `0x07`?
4. Gain Low/High — có không.
5. Giới hạn âm lượng — có không.
6. Gain mic — có không.
7. Factory reset — web FiiO có hiện cho JA11 không (contour: app thì không).
8. Phiên bản firmware — xác nhận lại `0x0B` trên dongle cross-flash của người dùng.

Mỗi lệnh xác minh được: ghi bytes gửi/nhận, phiên bản firmware, thiết bị, ngày, vào mục mới của tài liệu này
rồi mới cài vào `FiioJa11Driver`.

**Công cụ (M2):** trong app bật *Chế độ thử nghiệm* → **HID Log** → **Hướng dẫn bắt gói tin**.
- Đoạn mã `src/devtools/captureSnippet.ts` được dán vào Console của web FiiO Control. Nó chỉ bọc
  `HIDDevice.prototype.sendReport/sendFeatureReport` để ghi rồi gọi hàm gốc y nguyên, và nghe `inputreport`.
  Đoạn mã không tự gửi lệnh nào. `etMark("…")` thêm mốc, `etSave()` tải file JSON (`eleventune-hid-capture` v1).
- Nhập file vào HID Logger → bộ giải mã `drivers/fiioJa11/describe.ts` tô màu: cam = lệnh chưa có trong bảng,
  vàng = [gợi ý], đỏ = lệnh cấm. Nút **MD** xuất bảng Markdown để dán vào mục dưới đây.

## 7. Kết quả bắt gói tin

*(Chưa có. Dán bảng Markdown xuất từ HID Logger vào đây, mỗi tính năng một mục, kèm phiên bản firmware và ngày.)*
