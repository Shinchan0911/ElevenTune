# Hướng dẫn test thủ công

## Chuẩn bị

```powershell
npm install
npm run dev
```

Mở `http://localhost:5173` bằng **Chrome hoặc Edge** (WebHID chỉ chạy trên https:// hoặc localhost).
Đóng mọi tab khác đang dùng dongle (web FiiO Control, ja11-eq…) — WebHID không cho hai trang cùng mở một thiết bị.

Test tự động:

```powershell
npm test
```

## Desktop (Tauri) — chạy trước tiên

Chạy bản phát triển `npm run tauri dev`, hoặc cài file `src-tauri/target/release/bundle/nsis/ElevenTune_*_x64-setup.exe`.
Đóng mọi app khác đang giữ dongle (FiiO Control, trình duyệt mở web FiiO / ElevenTune web).

### D1. Kết nối
1. Mở app khi **chưa cắm** dongle → màn hình "Đang chờ dongle…".
2. Cắm dongle JA11 → trong ~1 giây app **tự kết nối**, vào tab Thiết bị: firmware 2.20, tần số mẫu.
   Thông tin có dòng Serial nếu dongle có số serial (ghi lại vào một Issue trên GitHub: có/không).
3. Màn hình kết nối không có nút "Tìm thiết bị" (app tự dò). Bấm **Ngắt kết nối** → app KHÔNG tự kết nối lại; bấm **Kết nối** ở danh sách thiết bị (hoặc rút ra cắm lại) → kết nối lại.
4. Rút dongle khi đang kết nối → "Thiết bị đã bị rút ra"; cắm lại → tự kết nối.
5. Cắm KT02H20 firmware gốc (nếu có) → hiện trong danh sách "Chưa hỗ trợ", không tự kết nối, không gửi lệnh.

### D2. Lưu vào DAC (không còn bước chọn lại thiết bị)
1. Tab EQ → USER1 → chỉnh 1 band → **Lưu vào DAC**.
2. Lớp phủ: "Đang lưu vào flash…" → "Thiết bị đang khởi động lại — đang tự kết nối lại…" → tự đóng, app vẫn ở tab EQ, có "Đã lưu vào DAC (giờ)".
3. Nếu sau ~8 giây vẫn hiện nút "Kết nối lại" → ghi lại vào một Issue trên GitHub kèm HID Log.

### D3. File và chia sẻ
1. Tab Preset → **Xuất tất cả (JSON)** / nút **APO** → hộp thoại "Save as" của Windows hiện ra, lưu được file.
2. **Nhập file…** → hộp thoại mở file của Windows.
3. **Chia sẻ** một preset → **Chép mã** → trên máy khác (hoặc cùng máy) tab Preset → **Dán văn bản** → dán → **Đọc** → hộp thoại nhập đúng tên/band.
4. HID Log → **TXT / MD / JSON** → hộp thoại "Save as".

## M1 — Khung dự án, nhận diện JA11, kiểm tra firmware, hệ số tần số PEQ

### A. Không có thiết bị (MockDriver)
1. Bấm **Dùng thiết bị mô phỏng** → vào tab **Thiết bị**.
   - Thấy "Firmware V2.2 đã được kiểm thử", **không** có huy hiệu "Chỉ đọc" ở thanh trên.
   - Thông tin: JadeAudio JA11, `2972:0102`, firmware `2.20`, 48 kHz.
2. Không có bước bắt buộc nào sau khi kết nối (không hỏi hồ sơ phần cứng).
3. Bật **Chế độ thử nghiệm**, ngắt kết nối, bấm **Mô phỏng firmware lạ** (giả lập 2.30):
   - Thấy cảnh báo vàng "Firmware 2.30 chưa được kiểm thử", huy hiệu **Chỉ đọc**.
   - Bấm "Tôi hiểu rủi ro, cho phép ghi" → hộp thoại xác nhận → OK → huy hiệu "Chỉ đọc" biến mất.
   - Bấm "Bật lại chế độ chỉ đọc" → huy hiệu quay lại.
4. Bật/tắt Chế độ thử nghiệm: danh sách Tính năng hiện/ẩn các mục "cần xác minh".
5. Đổi ngôn ngữ VI/EN ở thanh trên.

### B. Thiết bị thật chạy firmware JA11
1. Cắm dongle. Bấm **Chọn thiết bị…**, chọn "JadeAudio JA11".
2. Kỳ vọng ở tab Thiết bị:
   - Tên `JadeAudio JA11`, VID:PID `2972:0102`, họ firmware "Firmware JA11".
   - Phiên bản firmware: `2.20` nếu là V2.2 → banner xanh "đã được kiểm thử".
     Nếu là phiên bản khác → banner vàng, app ở **Chỉ đọc**. Ghi lại phiên bản vào một Issue trên GitHub.
   - Tần số mẫu: phát nhạc rồi bấm **Đọc lại** — giá trị phải khớp nguồn phát (ví dụ 48 kHz).
3. **Âm lượng không được đổi** khi kết nối: nghe trước/sau khi kết nối — mức âm như nhau.
4. Rút dongle khi đang kết nối → app quay về màn hình kết nối với thông báo "Thiết bị đã bị rút ra".
   Cắm lại → thiết bị hiện trong "Thiết bị đã cấp quyền" → **Kết nối** chạy lại được.
5. Mở DevTools (F12) → Console: không có lỗi đỏ. (Mọi lượt TX đều bắt đầu bằng `bb 0b` — chỉ lệnh đọc.
   HID Logger trực quan sẽ có ở M2.)
6. Mở web FiiO Control ở tab khác đang giữ thiết bị rồi bấm Kết nối ở ElevenTune → phải hiện lỗi rõ ràng
   "Không mở được thiết bị… đang giữ thiết bị".

### C. Thiết bị không chạy firmware JA11 (ví dụ KT02H20 firmware gốc, 31B2:xxxx)
1. **Chọn thiết bị…** → chọn thiết bị đó.
2. Kỳ vọng: màn hình **"Chưa hỗ trợ thiết bị này"**, có lý do, dòng "Không có lệnh nào được gửi tới thiết bị này".
3. Nút "Thiết bị của bạn có dùng được không?" mở trang hướng dẫn: không có link tải firmware hay công cụ flash.

### D. Hệ số tần số PEQ (Cài đặt → Nâng cao)
1. (Không cần kết nối.) Bấm nút **bánh răng** ở thanh trên → Cài đặt → Nâng cao.
2. Mặc định chọn **×1 (mặc định)**. Tab EQ **không** có nhãn "Đã bù tần số".
3. Chọn ×2 → Đóng → tab EQ có nhãn "Đã bù tần số ×2" ở góc khung đồ thị; bấm nhãn mở lại Cài đặt.
4. Chọn **Tự nhập**, gõ `9` → tự kẹp về 4; gõ `0.1` → kẹp về 0.5.
5. Ngắt kết nối, tải lại trang → hệ số vẫn giữ (cài đặt chung, không theo thiết bị; chỉnh được cả khi chưa kết nối). Đặt lại ×1 sau khi test.
6. Tab **Thính giác**: thẻ "Điện áp ra (ước tính SPL)" ghi "chưa hiệu chỉnh".

## M2 — HID Logger

### E1. Không cần thiết bị
1. Bật **Chế độ thử nghiệm** → nút **HID Log** xuất hiện ở thanh trên → bấm: panel mở ở dưới, chưa có gói.
2. **Nhập file…** → chọn `src/devtools/fixtures/ja11-sample-capture.json` → chuyển sang tab **File**, thấy các mốc (dải xanh),
   gói TX/RX có giải mã (ví dụ "REPLY 0x0B Phiên bản firmware 2.20", band PEQ, pregain "thanh ghi … → thực …").
3. Bật **Chỉ lệnh chưa biết** → chỉ còn mốc và các gói màu cam/vàng/đỏ (trong file mẫu: `0x42` chưa biết, `0x20` gợi ý).
4. Bấm **JSON**, **TXT**, **MD** → tải được 3 file; mở file MD thấy bảng Markdown.
5. Nhập một file không phải JSON → thông báo lỗi rõ ràng, panel không hỏng.
6. Nút phóng to / thu nhỏ và ✕ hoạt động. Đổi ngôn ngữ EN → chữ trong panel đổi.

### E2. Ghi trực tiếp với dongle thật
1. Mở HID Log, kết nối dongle → thấy mốc "Kết nối: JadeAudio JA11 (2972:102)" rồi các cặp TX `bb 0b … 0b …` / RX firmware, TX/RX `0x09`.
   **Mọi TX phải là GET (`bb 0b`)** — ElevenTune chưa gửi lệnh ghi nào ở M2.
2. Gõ mốc "Đọc lại" → Đánh dấu → bấm **Đọc lại** ở tab Thiết bị → thấy mốc rồi các gói mới.
3. **Tạm dừng** → Đọc lại → không có gói mới; **Tiếp tục** → có lại.
4. Rút dongle → mốc "Thiết bị rời USB".

### E3. Bắt gói tin từ web FiiO Control (tuỳ chọn — không bắt buộc cho JA11)
1. Làm theo trang **Hướng dẫn bắt gói tin** trong app (Ngắt kết nối ElevenTune trước).
2. Sau khi dán đoạn mã và kết nối dongle trên web FiiO, gõ `etCount()` — số phải tăng khi bấm chức năng trên web FiiO.
   Nếu luôn là 0 → ghi lại vào một Issue trên GitHub (câu hỏi mở: web FiiO dùng realm khác).
3. `etSave()` → nhập file vào ElevenTune → các mốc và gói hiện đúng.
4. (Tuỳ chọn) Gửi file JSON + bảng MD cho người phát triển để đối chiếu phần EQ ở M3.

## M3 — EQ (FiioJa11Driver)

Chuẩn bị: hạ âm lượng máy tính xuống thấp, phát một bài quen thuộc qua dongle. Mở **HID Log** (Chế độ thử nghiệm) để xem gói.

### F1. Mô phỏng (không cần thiết bị)
1. Dùng thiết bị mô phỏng → tab **EQ**: EQ đang tắt, có thông báo "EQ đang tắt".
2. Bật công tắc EQ → về USER1, bảng 5 band hiện ra. Chọn **Vocal** → bảng chỉ xem, có nút "Sao chép sang USER1".
3. Sao chép sang USER1 → USER1 được chọn, band giống Vocal, có dòng "chưa lưu".
4. Sửa gain band 1 thành 30 → tự kẹp về 12.0. Sửa Q thành 0 → kẹp về 0.10.
5. **Lưu vào DAC** → hiện "Đã lưu vào DAC (giờ)" (mô phỏng không khởi động lại nên không có nút Kết nối lại).

### F2. Dongle thật
1. Kết nối, mở tab EQ. Ghi lại preset và pregain đang hiện (để khôi phục nếu cần).
   - HID Log: chỉ có GET `0x16`, `0x18`, `0x17`, `0x15`×5, `0x16`.
2. Tắt/bật EQ → nghe thấy EQ tắt/bật; HID Log có SET `0x16 ← 4` rồi SET `0x16 ← <preset>`.
3. Chọn Vocal / Classic / Bass → nghe đổi; bảng hiện band của preset (chỉ xem).
4. Chọn USER1. Đặt band 1: Peak 1000 Hz, +6 dB, Q 1 → nghe rõ vùng trung tăng; đặt lại 0 dB → mất.
5. **Pregain**: đặt 0 dB với mọi band 0 dB → to xấp xỉ preset nhà máy (Vocal/Classic). Đặt −12 dB → nhỏ hơn rõ.
6. Thử Low shelf 100 Hz +6 dB và High shelf 8000 Hz +6 dB → nghe bass/treble tăng.
7. **Lưu vào DAC**: lớp phủ "Đang lưu vào flash…" → dongle khởi động lại → trong ≤ 2,5 s lớp phủ đổi thành
   **"Đã lưu vào DAC"** với nút **Kết nối lại**. Bấm → chọn JadeAudio JA11 → app ở lại tab EQ, thấy "Đã lưu vào DAC (giờ)".
   - Bấm **Để sau** → lớp phủ đóng, về màn hình kết nối như bình thường.
8. Rút dongle, cắm vào máy khác / điện thoại → EQ đã lưu vẫn còn (nghe được).
9. Tắt EQ → Lưu vào DAC → rút/cắm lại → khởi động với EQ tắt.
10. Firmware lạ / Chỉ đọc: các nút ghi bị khoá, HID Log không có SET nào.

## M4 — Đồ thị kéo thả realtime + auto-pregain

### G1. Mô phỏng
1. Mô phỏng → EQ → bật EQ → Vocal → Sao chép sang USER1. Đồ thị hiện 5 điểm; Auto-pregain đang bật → pregain tự hạ ≈ −6,3 dB, "Đỉnh (gồm pregain)" ≈ 0 dB.
2. Kéo điểm 4 sang phải, xuống dưới → đường cong, bảng và dòng mô tả đổi theo ngay. Pregain KHÔNG tự tăng lại.
3. Rê chuột lên một điểm, lăn chuột → Q đổi; trang không cuộn. Rê ra ngoài điểm, lăn → trang cuộn bình thường.
4. Nhấp đúp một điểm → gain về 0. Tab tới một điểm, dùng ←→↑↓ / PgUp PgDn (Shift = bước lớn).
5. Tắt Auto-pregain, kéo một band lên +10 dB → vùng đỏ và "có thể méo" hiện ra. Bật lại → pregain hạ, cảnh báo mất.
6. "Đọc lại từ DAC" sau khi kéo → giá trị trong bảng giữ đúng giá trị cuối (lệnh cuối đã được gửi).
7. Cài đặt → hệ số ×2 → nhãn "Đã bù tần số ×2" ở góc đồ thị.
8. Điện thoại (Chrome Android hoặc thu nhỏ cửa sổ): kéo điểm bằng ngón tay, trang không cuộn theo.

### G2. Dongle thật
1. Mở HID Log. USER1, kéo một điểm liên tục ~5 giây → nghe EQ đổi mượt, không tiếng lụp bụp; HID Log: các SET `0x15` cách nhau ≥ ~30 ms; không có lỗi.
2. Thả chuột → giá trị cuối trong bảng = giá trị đọc lại (bấm "Đọc lại từ DAC").
3. So tai: Peak 1 kHz +6 dB Q1 và Low shelf 100 Hz +6 dB nghe đúng như đường cong.
4. Kéo nhanh liên tục nhiều band ~30 giây → thiết bị không treo / không rời USB. Nếu có: ghi lại, tăng `REALTIME_GAP_MS` (driver) và báo lại.
5. Lưu vào DAC sau khi kéo → các lệnh đang chờ được gửi trước rồi mới lưu.

## M5 — Preset, nhập/xuất, undo/redo, A/B, chia sẻ

### H1. Mô phỏng
1. Tab EQ (USER1): đổi gain band 1 vài lần → **Hoàn tác** / **Làm lại** (hoặc Ctrl+Z / Ctrl+Y) đi đúng từng bước; kéo đồ thị liên tục chỉ tính là 1 bước.
2. **A/B**: bấm → sang B (giống A) → chỉnh → bấm → về A (giá trị cũ) → bấm → B (giá trị vừa chỉnh).
3. **Bypass** → EQ tắt (nút viền vàng); bấm lại → bật về preset cũ.
4. **Lưu thành preset** → đặt tên + mô tả → tab Preset có preset mới với đường cong thu nhỏ và mô tả.
5. Tab Preset → **Dán văn bản** → dán một file AutoEQ 10 band → **Đọc** → hộp thoại: "Band: 10 → 5", sai lệch, đường gốc (vàng) và đường sau gom (xanh).
   → **Lưu & áp dụng** → chuyển sang tab EQ, bảng 5 band mới, pregain theo Preamp.
6. **Nhập file…** với `ParametricEQ.txt` tải từ AutoEQ cho tai nghe của bạn → tên preset lấy từ tên file.
7. File lỗi (ảnh, file trống) → thông báo lỗi rõ, không hỏng app.
8. **Chia sẻ** → mã `eleventune:v1.…`; **Chép mã** → **Dán văn bản** → dán → **Đọc** → hộp thoại nhập đúng tên và band.
9. Tìm kiếm theo tên hoặc mô tả, **Sửa** tên/mô tả, **Xoá** (có xác nhận), **Xuất tất cả (JSON)** rồi **Nhập file…** lại file đó → preset quay lại.
10. Tải lại trang → thư viện vẫn còn (IndexedDB).

### H2. Dongle thật
1. Áp dụng một preset AutoEQ cho tai nghe đang dùng → nghe thay đổi; HID Log: SET `0x15`×5 + `0x17`.
2. Lưu vào DAC → rút/cắm lại → preset vẫn còn.
3. Áp dụng preset khi đang ở Vocal / EQ tắt → app tự chuyển sang USER1 rồi ghi.

## M6 — Âm lượng, mic, UAC

### I1. Mô phỏng
1. Tab **Âm lượng**: số bậc / 60 và dB; −/+ và thanh trượt đổi giá trị; **Đọc lại** giữ đúng giá trị.
2. Tab **Thiết bị** → "Cài đặt thiết bị": đổi **Mic** → hỏi xác nhận → lớp phủ "Đổi mic" → giá trị mới.
3. **UAC** (hiện cho mọi người dùng) → đổi → xác nhận → giá trị mới.
4. Tab **Âm thanh**: giải thích JA11 không có bộ lọc số / gain / cân bằng.

### I2. Dongle thật (bản desktop) — mở HID Log
1. Kết nối: âm lượng hiển thị đúng như trước khi mở app (app KHÔNG ghi `0x02` khi kết nối — HID Log chỉ có GET `0x02`).
2. Hạ âm lượng vài bậc bằng nút − → nghe nhỏ dần, ~1 dB mỗi bậc; HID Log: SET `0x02 ← n`. Kéo thanh trượt nhanh → không lỗi, giá trị cuối đúng (Đọc lại).
3. Mic: Tắt → xác nhận → dongle khởi động lại (~2 s) → app tự kết nối lại → hiện "Tắt". Gọi thử / ghi âm: mic không thu. Bật lại tương tự.
4. UAC: 2.0 → 1.0 → xác nhận → dongle khởi động lại → Windows nhận lại thiết bị âm thanh → app hiện "UAC 1.0".
   Kiểm tra Windows Sound → Properties → Advanced: định dạng tối đa giảm (UAC 1.0). Đổi lại **UAC 2.0** sau khi test. Ghi kết quả vào một Issue trên GitHub
   (nếu lệnh không có tác dụng hoặc thiết bị không quay lại → báo ngay, kèm HID Log).

### I3. Mic với tai nghe có mic (jack 4 nấc) — trạng thái "không trả lời"
1. Cắm tai nghe có mic → tab Thiết bị → Mic **Bật** → hộp xác nhận có thêm lưu ý về tai nghe có mic → OK.
2. Dongle khởi động lại, Windows có "Microphone (… JadeAudio JA11)". App kết nối lại và chạy bình thường, hoặc (khi dongle bị đơ)
   hiện thẻ vàng **"Dongle bị đơ — không trả lời lệnh"** ở tab Thiết bị (không có dãy lỗi đỏ, không tự gửi lệnh nào).
3. Nói thử vào mic (Windows Settings → Sound → Input) → mic thu được.
4. Nếu thẻ vàng hiện: làm theo hướng dẫn — rút dongle, **chờ 5 giây**, cắm lại → app tự kết nối, thẻ biến mất, đọc được EQ/cài đặt.
   Ghi lại nếu chờ 5 giây vẫn chưa đủ.
5. (Lỗi này lúc có lúc không — nếu thẻ không hiện, app chạy bình thường với mic bật là đạt.)

Ghi kết quả (ngày, thiết bị, phiên bản firmware, đạt/không đạt) vào một Issue trên GitHub.

## K. Bản thương mại v2

### K1. Preset chính + menu khay (dongle thật, bản exe)
1. Áp dụng một preset → trang Preset: preset đó có viền xanh và ô "✓ Đang sử dụng" (giữ nguyên vị trí). Quit từ khay → DAC về EQ lúc mở app.
2. Chuột phải biểu tượng khay → danh sách preset, ✓ ở preset đang dùng. Bấm preset khác → EQ đổi ngay, cửa sổ không mở.
   Làm lại sau khi app ẩn ở khay > 5 phút → vẫn đổi ngay (không trễ).
3. Rút dongle → mục preset trong menu khay bị mờ, có dòng "Chưa kết nối dongle".

### K2. Ô Đang phát
0. Apple Music: phát bài → ảnh bìa hiện (có thể sau 1–2 giây).
1. Mở Spotify/YouTube (Edge/Chrome) và phát nhạc → trang EQ hiện tên bài, ca sĩ, ảnh bìa, tên app; vạch L/R nhảy theo nhạc.
2. Nút trước / phát-dừng / sau điều khiển được trình phát. Dừng nhạc → vạch về 0.
3. Thu app xuống khay vài phút → Task Manager: CPU của ElevenTune ~0%.

### K3. AutoEQ
1. Công cụ → AutoEQ → gõ tên tai nghe → danh sách hiện (cần mạng). Chọn → đồ thị + 5 band, mức lệch giảm.
2. Đổi mục tiêu Harman in-ear / over-ear / Diffuse field / Phẳng → kết quả đổi. "Áp dụng" → nghe; "Lưu thành preset".
3. Ngắt mạng → tìm → báo lỗi rõ ràng; vẫn mở được file CSV.

### K4. EQ theo sở thích
1. Phát nhạc bằng Spotify/YouTube → Công cụ → EQ theo sở thích → Bắt đầu: Spotify/YouTube tự dừng, bài mẫu tự phát (cần mạng).
2. 9 lượt A/B → "Dùng EQ này" → bài mẫu dừng, Spotify/YouTube phát tiếp. Thử lại với "Bỏ" và rời trang giữa chừng.

### K4b. AutoEQ bố cục mới
1. Tìm tai nghe → đồ thị 4–5 đường, 5 band hiện ở dưới. Đổi thông số (tăng bass, độ nghiêng, vùng chuyển tiếp…) → kết quả đổi.
2. Kéo thanh gain dọc / đổi P/LS/HS / nhập Freq, Q → đồ thị "Sau EQ" đổi ngay. Bật "Nghe trực tiếp" → nghe thay đổi trên DAC.

### K5. Ngôn ngữ, HID Logger
1. Cài đặt → Ngôn ngữ (sổ xuống) → English / Tiếng Việt đổi ngay, mở lại app vẫn giữ.
2. Bật Chế độ nhà phát triển → Mở HID Logger → thao tác EQ → gói TX/RX có độ trễ; bấm một gói → bảng byte; tìm "0x15" → chỉ còn gói band.
