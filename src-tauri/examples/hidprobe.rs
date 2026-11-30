//! Chẩn đoán: gửi 2 lệnh ĐỌC của firmware JA11 (GET 0x0B firmware, GET 0x16 preset) và in mọi input report
//! nhận được trong 2 giây. KHÔNG gửi lệnh ghi nào. Chỉ dùng với thiết bị 2972 "JadeAudio JA11".
use std::time::{Duration, Instant};

fn main() {
    let api = hidapi::HidApi::new().expect("HID");
    let info = api
        .device_list()
        .find(|d| d.vendor_id() == 0x2972 && d.product_string() == Some("JadeAudio JA11"))
        .expect("không thấy JadeAudio JA11");
    println!("mở {:04x}:{:04x} iface={} {}", info.vendor_id(), info.product_id(), info.interface_number(), info.path().to_string_lossy());
    let dev = info.open_device(&api).expect("open");
    let gets: [&[u8]; 2] = [
        &[0x02, 0xbb, 0x0b, 0x00, 0x00, 0x0b, 0x00, 0x00, 0xee], // GET firmware
        &[0x02, 0xbb, 0x0b, 0x00, 0x00, 0x16, 0x00, 0x00, 0xee], // GET preset
    ];
    for g in gets {
        match dev.write(g) {
            Ok(n) => println!("TX {} → write trả {n}", hex(g)),
            Err(e) => println!("TX {} → LỖI {e}", hex(g)),
        }
        let t0 = Instant::now();
        let mut buf = [0u8; 256];
        while t0.elapsed() < Duration::from_millis(1000) {
            match dev.read_timeout(&mut buf, 100) {
                Ok(0) => {}
                Ok(n) => println!("  RX +{}ms {}", t0.elapsed().as_millis(), hex(&buf[..n])),
                Err(e) => {
                    println!("  RX lỗi {e}");
                    break;
                }
            }
        }
    }
}

fn hex(b: &[u8]) -> String {
    b.iter().map(|x| format!("{x:02x}")).collect::<Vec<_>>().join(" ")
}
