//! Khôi phục khi kẹt ở "mic bật" (firmware không trả lời lệnh): gửi MỘT lệnh ghi tắt mic
//! (SET 0x12 ← 0, cùng byte app gửi khi bấm "Tắt") tới "JadeAudio JA11". Không gửi gì khác.
fn main() {
    let api = hidapi::HidApi::new().expect("HID");
    let info = api
        .device_list()
        .find(|d| d.vendor_id() == 0x2972 && d.product_string() == Some("JadeAudio JA11"))
        .expect("không thấy JadeAudio JA11");
    println!("mở {:04x}:{:04x} iface={}", info.vendor_id(), info.product_id(), info.interface_number());
    let dev = info.open_device(&api).expect("open");
    let pkt = [0x02u8, 0xaa, 0x0a, 0x00, 0x00, 0x12, 0x01, 0x00, 0x00, 0xee];
    match dev.write(&pkt) {
        Ok(n) => println!("TX SET mic=0 → write trả {n}"),
        Err(e) => println!("TX lỗi {e}"),
    }
}
