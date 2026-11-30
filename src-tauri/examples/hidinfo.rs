//! Công cụ chẩn đoán (chỉ ĐỌC): liệt kê interface HID của thiết bị VID 0x2972 / 0x31B2 và ID report
//! trong report descriptor. Không gửi lệnh nào tới thiết bị.
//! Chạy: cargo run --example hidinfo --manifest-path src-tauri/Cargo.toml

fn main() {
    let api = hidapi::HidApi::new().expect("HID");
    for d in api.device_list().filter(|d| d.vendor_id() == 0x2972 || d.vendor_id() == 0x31b2) {
        println!(
            "{:04x}:{:04x} '{}' iface={} usage_page=0x{:04x} usage=0x{:04x} path={}",
            d.vendor_id(),
            d.product_id(),
            d.product_string().unwrap_or(""),
            d.interface_number(),
            d.usage_page(),
            d.usage(),
            d.path().to_string_lossy()
        );
        match api.open_path(d.path()) {
            Ok(dev) => {
                let mut buf = [0u8; 4096];
                match dev.get_report_descriptor(&mut buf) {
                    Ok(n) => {
                        let hex: Vec<String> = buf[..n].iter().map(|b| format!("{b:02x}")).collect();
                        println!("  descriptor ({n} bytes): {}", hex.join(" "));
                    }
                    Err(e) => println!("  descriptor: lỗi {e}"),
                }
            }
            Err(e) => println!("  open: lỗi {e}"),
        }
    }
}
