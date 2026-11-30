//! Chẩn đoán (chỉ ĐỌC): in mọi thiết bị HID mà hidapi thấy, và số lượng. Không mở, không gửi gì.
fn main() {
    let api = hidapi::HidApi::new().expect("HID");
    let list: Vec<_> = api.device_list().collect();
    println!("tổng: {}", list.len());
    for d in list {
        if d.vendor_id() == 0x2972 || d.product_string().unwrap_or("").contains("JA11") || d.path().to_string_lossy().contains("2972") {
            println!(
                "{:04x}:{:04x} '{}' serial={:?} iface={} usage_page=0x{:04x} path={}",
                d.vendor_id(),
                d.product_id(),
                d.product_string().unwrap_or(""),
                d.serial_number(),
                d.interface_number(),
                d.usage_page(),
                d.path().to_string_lossy()
            );
        }
    }
}
