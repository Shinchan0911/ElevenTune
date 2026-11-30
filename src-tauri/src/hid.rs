//! Truy cập USB HID cho bản desktop (thay WebHID).
//!
//! - Chỉ liệt kê thiết bị VID 0x2972 (firmware JA11) và 0x31B2 (KT02H20 gốc — để báo "Chưa hỗ trợ").
//! - Lớp này CHỈ chuyển byte: không biết lệnh DSP, không chặn/tự sinh lệnh. Allowlist lệnh nằm ở driver (TypeScript).
//! - Mỗi thiết bị mở 2 handle: một để ghi, một cho luồng đọc (không khoá lẫn nhau).
//! - Không bao giờ gửi gì khi liệt kê hay mở thiết bị. Không có lệnh flash / boot.

use hidapi::{HidApi, HidDevice};
use serde::Serialize;
use std::collections::{BTreeSet, HashMap};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};

const VENDORS: [u16; 2] = [0x2972, 0x31b2];

#[derive(Serialize, Clone, PartialEq, Debug)]
#[serde(rename_all = "camelCase")]
pub struct HidInfo {
    pub path: String,
    pub vendor_id: u16,
    pub product_id: u16,
    pub product_name: String,
    pub serial: Option<String>,
    pub interface_number: i32,
    pub usage_page: u16,
    pub usage: u16,
    pub output_report_ids: Vec<u8>,
    pub input_report_ids: Vec<u8>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct InputEvent {
    handle: u32,
    report_id: u8,
    data: Vec<u8>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ClosedEvent {
    handle: u32,
    error: String,
}

struct OpenDevice {
    writer: Mutex<HidDevice>,
    stop: Arc<AtomicBool>,
}

pub struct HidState {
    api: Mutex<HidApi>,
    open: Mutex<HashMap<u32, Arc<OpenDevice>>>,
    next: Mutex<u32>,
    /// Cache ID report theo path (đọc descriptor cần mở thiết bị — chỉ làm 1 lần mỗi path).
    report_cache: Mutex<HashMap<String, (Vec<u8>, Vec<u8>)>>,
}

impl HidState {
    pub fn new() -> Result<Self, String> {
        let api = HidApi::new().map_err(|e| format!("Không khởi tạo được HID: {e}"))?;
        Ok(Self {
            api: Mutex::new(api),
            open: Mutex::new(HashMap::new()),
            next: Mutex::new(1),
            report_cache: Mutex::new(HashMap::new()),
        })
    }
}

/// Lấy danh sách report ID (output, input) từ report descriptor. Bỏ qua item dài; không xử lý Push/Pop.
pub fn parse_report_ids(desc: &[u8]) -> (Vec<u8>, Vec<u8>) {
    let mut outs = BTreeSet::new();
    let mut ins = BTreeSet::new();
    let mut rid: u8 = 0;
    let mut i = 0usize;
    while i < desc.len() {
        let prefix = desc[i];
        if prefix == 0xFE {
            // long item: 0xFE, size, tag, data…
            let size = *desc.get(i + 1).unwrap_or(&0) as usize;
            i += 3 + size;
            continue;
        }
        let size = match prefix & 0x03 {
            0 => 0,
            1 => 1,
            2 => 2,
            _ => 4,
        };
        let mut value: u32 = 0;
        for k in 0..size {
            value |= (*desc.get(i + 1 + k).unwrap_or(&0) as u32) << (8 * k);
        }
        match prefix & 0xFC {
            0x84 => rid = value as u8, // Global: Report ID
            0x80 => {
                ins.insert(rid);
            } // Main: Input
            0x90 => {
                outs.insert(rid);
            } // Main: Output
            _ => {}
        }
        i += 1 + size;
    }
    (outs.into_iter().collect(), ins.into_iter().collect())
}

fn report_ids_for(state: &HidState, api: &HidApi, path: &std::ffi::CStr) -> (Vec<u8>, Vec<u8>) {
    let key = path.to_string_lossy().to_string();
    if let Some(v) = state.report_cache.lock().unwrap().get(&key) {
        return v.clone();
    }
    let ids = match api.open_path(path) {
        Ok(dev) => {
            let mut buf = [0u8; 4096];
            match dev.get_report_descriptor(&mut buf) {
                Ok(n) => parse_report_ids(&buf[..n]),
                Err(_) => (vec![], vec![]),
            }
        }
        Err(_) => (vec![], vec![]),
    };
    state.report_cache.lock().unwrap().insert(key, ids.clone());
    ids
}

fn list_devices(state: &HidState) -> Result<Vec<HidInfo>, String> {
    let mut api = state.api.lock().map_err(|_| "HID đang bận".to_string())?;
    api.refresh_devices().map_err(|e| format!("Không liệt kê được thiết bị HID: {e}"))?;
    let infos: Vec<_> = api
        .device_list()
        .filter(|d| VENDORS.contains(&d.vendor_id()))
        .map(|d| (d.path().to_owned(), d.clone()))
        .collect();
    let mut out = Vec::new();
    for (path, d) in infos {
        // Chỉ đọc descriptor của thiết bị firmware JA11 (cần ID report để chọn đúng interface).
        let (outs, ins) = if d.vendor_id() == 0x2972 { report_ids_for(state, &api, &path) } else { (vec![], vec![]) };
        out.push(HidInfo {
            path: path.to_string_lossy().to_string(),
            vendor_id: d.vendor_id(),
            product_id: d.product_id(),
            product_name: d.product_string().unwrap_or("").to_string(),
            serial: d.serial_number().filter(|s| !s.is_empty()).map(|s| s.to_string()),
            interface_number: d.interface_number(),
            usage_page: d.usage_page(),
            usage: d.usage(),
            output_report_ids: outs,
            input_report_ids: ins,
        });
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

#[tauri::command]
pub fn hid_list(state: State<'_, HidState>) -> Result<Vec<HidInfo>, String> {
    list_devices(&state)
}

#[tauri::command]
pub fn hid_open(app: AppHandle, state: State<'_, HidState>, path: String) -> Result<u32, String> {
    let cpath = std::ffi::CString::new(path.clone()).map_err(|_| "Đường dẫn thiết bị không hợp lệ".to_string())?;
    let (writer, reader) = {
        let api = state.api.lock().map_err(|_| "HID đang bận".to_string())?;
        let w = api
            .open_path(&cpath)
            .map_err(|e| format!("Không mở được thiết bị: {e}. Có thể một app khác (FiiO Control, trình duyệt) đang giữ thiết bị."))?;
        let r = api.open_path(&cpath).map_err(|e| format!("Không mở được thiết bị để đọc: {e}"))?;
        (w, r)
    };
    let handle = {
        let mut n = state.next.lock().unwrap();
        let h = *n;
        *n += 1;
        h
    };
    let stop = Arc::new(AtomicBool::new(false));
    let stop_reader = stop.clone();
    let app_reader = app.clone();
    thread::spawn(move || {
        let mut buf = [0u8; 256];
        while !stop_reader.load(Ordering::Relaxed) {
            match reader.read_timeout(&mut buf, 100) {
                Ok(0) => continue,
                Ok(n) => {
                    // Report có đánh số: byte đầu là report ID (JA11 dùng report 0x02).
                    let _ = app_reader.emit("hid-input", InputEvent { handle, report_id: buf[0], data: buf[1..n].to_vec() });
                }
                Err(e) => {
                    if !stop_reader.load(Ordering::Relaxed) {
                        let _ = app_reader.emit("hid-closed", ClosedEvent { handle, error: e.to_string() });
                    }
                    break;
                }
            }
        }
    });
    state
        .open
        .lock()
        .unwrap()
        .insert(handle, Arc::new(OpenDevice { writer: Mutex::new(writer), stop }));
    Ok(handle)
}

#[tauri::command]
pub fn hid_write(state: State<'_, HidState>, handle: u32, report_id: u8, data: Vec<u8>) -> Result<(), String> {
    let dev = state
        .open
        .lock()
        .unwrap()
        .get(&handle)
        .cloned()
        .ok_or_else(|| "Thiết bị chưa được mở hoặc đã bị rút ra.".to_string())?;
    let mut buf = Vec::with_capacity(data.len() + 1);
    buf.push(report_id);
    buf.extend_from_slice(&data);
    let w = dev.writer.lock().map_err(|_| "HID đang bận".to_string())?;
    // hidapi trên Windows tự đệm tới độ dài output report.
    w.write(&buf).map_err(|e| format!("Gửi lệnh HID thất bại: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn hid_close(state: State<'_, HidState>, handle: u32) -> Result<(), String> {
    if let Some(dev) = state.open.lock().unwrap().remove(&handle) {
        dev.stop.store(true, Ordering::Relaxed);
    }
    Ok(())
}

/// Luồng theo dõi cắm/rút: mỗi giây so danh sách path; đổi thì phát "hid-devices-changed".
pub fn spawn_hotplug(app: AppHandle) {
    thread::spawn(move || {
        let mut last: Vec<String> = Vec::new();
        loop {
            thread::sleep(Duration::from_millis(1000));
            let state: State<'_, HidState> = app.state();
            if let Ok(list) = list_devices(&state) {
                let paths: Vec<String> = list.iter().map(|d| d.path.clone()).collect();
                if paths != last {
                    last = paths;
                    let _ = app.emit("hid-devices-changed", ());
                }
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::parse_report_ids;

    #[test]
    fn parses_report_ids_of_vendor_collection() {
        // Usage Page (Vendor 0xFF00), Usage 1, Collection, Report ID 2, Report Size 8, Report Count 20,
        // Usage 1, Input; Usage 1, Output; Report ID 0x4B, Usage 2, Output; End Collection
        let desc = [
            0x06, 0x00, 0xFF, 0x09, 0x01, 0xA1, 0x01, 0x85, 0x02, 0x75, 0x08, 0x95, 0x14, 0x09, 0x01, 0x81, 0x02, 0x09,
            0x01, 0x91, 0x02, 0x85, 0x4B, 0x09, 0x02, 0x91, 0x02, 0xC0,
        ];
        let (outs, ins) = parse_report_ids(&desc);
        assert_eq!(outs, vec![0x02, 0x4B]);
        assert_eq!(ins, vec![0x02]);
    }

    #[test]
    fn no_report_id_means_zero() {
        let desc = [0x06, 0x00, 0xFF, 0xA1, 0x01, 0x81, 0x02, 0xC0];
        assert_eq!(parse_report_ids(&desc), (vec![], vec![0]));
    }

    #[test]
    fn tolerates_truncated_descriptor() {
        let desc = [0x85];
        let _ = parse_report_ids(&desc);
    }
}
