//! Ô "Đang phát": bài đang phát trên máy (Windows Media Session, giống bảng media của Windows)
//! và mức âm thanh đầu ra (WASAPI IAudioMeterInformation — chỉ đọc mức đỉnh, không ghi âm, không bắt âm thanh).
//!
//! Tiết kiệm tài nguyên: frontend chỉ hỏi khi cửa sổ đang hiện; luồng đo mức tự dừng sau 2 giây không ai hỏi.

use serde::Serialize;

#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct MediaInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub playing: bool,
    /// Ứng dụng đang phát (AppUserModelId, ví dụ "Spotify.exe").
    pub app: String,
    pub can_prev: bool,
    pub can_next: bool,
    /// Ảnh bìa dạng data URL (chỉ trả khi `with_thumb`).
    pub thumb: Option<String>,
}

#[cfg(windows)]
mod imp {
    use super::MediaInfo;
    use std::sync::OnceLock;
    use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
    use std::time::{Duration, SystemTime, UNIX_EPOCH};
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::{Buffer, DataReader, InputStreamOptions};
    use windows::Win32::Media::Audio::Endpoints::IAudioMeterInformation;
    use windows::Win32::Media::Audio::{IMMDeviceEnumerator, MMDeviceEnumerator, eConsole, eRender};
    use windows::Win32::System::Com::{CLSCTX_ALL, COINIT_MULTITHREADED, CoCreateInstance, CoInitializeEx};

    static MANAGER: OnceLock<Result<Manager, String>> = OnceLock::new();

    fn manager() -> Result<Manager, String> {
        MANAGER
            .get_or_init(|| {
                Manager::RequestAsync()
                    .and_then(|op| op.join())
                    .map_err(|e| format!("Không mở được Windows Media Session: {e}"))
            })
            .clone()
    }

    fn session() -> Result<Option<Session>, String> {
        let m = manager()?;
        Ok(m.GetCurrentSession().ok())
    }

    fn thumb(s: &Session) -> Option<String> {
        let props = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
        let r = props.Thumbnail().ok()?;
        let stream = r.OpenReadAsync().ok()?.join().ok()?;
        let ctype = stream.ContentType().map(|h| h.to_string()).unwrap_or_default();
        // Một số app (Apple Music…) báo Size() = 0 → đọc từng khúc tới khi hết, tối đa 4 MB.
        const CHUNK: u32 = 256 * 1024;
        const MAX: usize = 4 * 1024 * 1024;
        let mut bytes: Vec<u8> = Vec::new();
        loop {
            let buf = Buffer::Create(CHUNK).ok()?;
            let out = stream.ReadAsync(&buf, CHUNK, InputStreamOptions::Partial).ok()?.join().ok()?;
            let n = out.Length().ok()? as usize;
            if n == 0 {
                break;
            }
            let reader = DataReader::FromBuffer(&out).ok()?;
            let mut chunk = vec![0u8; n];
            reader.ReadBytes(&mut chunk).ok()?;
            bytes.extend_from_slice(&chunk);
            if bytes.len() > MAX {
                return None;
            }
        }
        if bytes.is_empty() {
            return None;
        }
        let mime = if ctype.starts_with("image/") { ctype } else { sniff(&bytes).to_string() };
        Some(format!("data:{mime};base64,{}", base64(&bytes)))
    }

    /// Đoán loại ảnh từ vài byte đầu khi app không báo ContentType.
    fn sniff(b: &[u8]) -> &'static str {
        if b.starts_with(&[0xFF, 0xD8]) {
            "image/jpeg"
        } else if b.starts_with(&[0x89, 0x50, 0x4E, 0x47]) {
            "image/png"
        } else if b.len() > 12 && &b[8..12] == b"WEBP" {
            "image/webp"
        } else if b.starts_with(b"BM") {
            "image/bmp"
        } else {
            "image/png"
        }
    }

    fn base64(data: &[u8]) -> String {
        const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        let mut s = String::with_capacity(data.len().div_ceil(3) * 4);
        for c in data.chunks(3) {
            let b = [c[0], *c.get(1).unwrap_or(&0), *c.get(2).unwrap_or(&0)];
            let n = (b[0] as u32) << 16 | (b[1] as u32) << 8 | b[2] as u32;
            s.push(T[(n >> 18) as usize & 63] as char);
            s.push(T[(n >> 12) as usize & 63] as char);
            s.push(if c.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
            s.push(if c.len() > 2 { T[n as usize & 63] as char } else { '=' });
        }
        s
    }

    pub fn get(with_thumb: bool) -> Result<Option<MediaInfo>, String> {
        let Some(s) = session()? else { return Ok(None) };
        let props = match s.TryGetMediaPropertiesAsync().and_then(|op| op.join()) {
            Ok(p) => p,
            Err(_) => return Ok(None),
        };
        let mut info = MediaInfo {
            title: props.Title().map(|h| h.to_string()).unwrap_or_default(),
            artist: props.Artist().map(|h| h.to_string()).unwrap_or_default(),
            album: props.AlbumTitle().map(|h| h.to_string()).unwrap_or_default(),
            app: s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default(),
            ..Default::default()
        };
        if let Ok(pb) = s.GetPlaybackInfo() {
            info.playing = pb.PlaybackStatus().map(|st| st == Status::Playing).unwrap_or(false);
            if let Ok(c) = pb.Controls() {
                info.can_prev = c.IsPreviousEnabled().unwrap_or(false);
                info.can_next = c.IsNextEnabled().unwrap_or(false);
            }
        }
        if with_thumb {
            info.thumb = thumb(&s);
        }
        Ok(Some(info))
    }

    pub fn control(action: &str) -> Result<(), String> {
        let Some(s) = session()? else { return Ok(()) };
        let op = match action {
            "toggle" => s.TryTogglePlayPauseAsync(),
            "next" => s.TrySkipNextAsync(),
            "prev" => s.TrySkipPreviousAsync(),
            _ => return Err(format!("Lệnh media không hợp lệ: {action}")),
        };
        op.and_then(|o| o.join()).map(|_| ()).map_err(|e| format!("Không điều khiển được trình phát: {e}"))
    }

    // ---- tạm dừng / phát lại mọi trình phát (công cụ EQ theo sở thích) ----

    static PAUSED: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

    /// Tạm dừng mọi trình phát đang phát; nhớ lại để phát tiếp sau. Trả số trình phát đã dừng.
    pub fn pause_all() -> Result<u32, String> {
        let m = manager()?;
        let sessions = m.GetSessions().map_err(|e| e.to_string())?;
        let mut paused = Vec::new();
        for s in sessions {
            let playing = s
                .GetPlaybackInfo()
                .and_then(|p| p.PlaybackStatus())
                .map(|st| st == Status::Playing)
                .unwrap_or(false);
            if playing && s.TryPauseAsync().and_then(|o| o.join()).unwrap_or(false) {
                paused.push(s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default());
            }
        }
        let n = paused.len() as u32;
        if let Ok(mut p) = PAUSED.lock() {
            *p = paused;
        }
        Ok(n)
    }

    /// Phát tiếp các trình phát đã bị `pause_all` dừng.
    pub fn resume_paused() -> Result<(), String> {
        let ids = PAUSED.lock().map(|mut p| std::mem::take(&mut *p)).unwrap_or_default();
        if ids.is_empty() {
            return Ok(());
        }
        let m = manager()?;
        let sessions = m.GetSessions().map_err(|e| e.to_string())?;
        for s in sessions {
            let id = s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default();
            if ids.contains(&id) {
                let _ = s.TryPlayAsync().and_then(|o| o.join());
            }
        }
        Ok(())
    }

    // ---- mức âm thanh ----

    static LEVEL_L: AtomicU32 = AtomicU32::new(0);
    static LEVEL_R: AtomicU32 = AtomicU32::new(0);
    static LAST_ASK: AtomicU64 = AtomicU64::new(0);
    static RUNNING: AtomicBool = AtomicBool::new(false);

    fn now_ms() -> u64 {
        SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
    }

    fn open_meter() -> Option<IAudioMeterInformation> {
        unsafe {
            let en: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()?;
            let dev = en.GetDefaultAudioEndpoint(eRender, eConsole).ok()?;
            dev.Activate::<IAudioMeterInformation>(CLSCTX_ALL, None).ok()
        }
    }

    fn meter_loop() {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let mut meter: Option<IAudioMeterInformation> = None;
        let mut opened_at = 0u64;
        loop {
            let now = now_ms();
            if now.saturating_sub(LAST_ASK.load(Ordering::Relaxed)) > 2000 {
                break;
            }
            // Mở lại mỗi 3 giây để theo thiết bị phát mặc định khi người dùng đổi (cắm dongle khác).
            if meter.is_none() || now.saturating_sub(opened_at) > 3000 {
                meter = open_meter();
                opened_at = now;
            }
            let (mut l, mut r) = (0f32, 0f32);
            if let Some(m) = &meter {
                unsafe {
                    let ch = m.GetMeteringChannelCount().unwrap_or(0);
                    if ch >= 2 {
                        let mut v = [0f32; 2];
                        if m.GetChannelsPeakValues(&mut v).is_ok() {
                            (l, r) = (v[0], v[1]);
                        }
                    } else if let Ok(p) = m.GetPeakValue() {
                        (l, r) = (p, p);
                    }
                }
            }
            LEVEL_L.store(l.to_bits(), Ordering::Relaxed);
            LEVEL_R.store(r.to_bits(), Ordering::Relaxed);
            std::thread::sleep(Duration::from_millis(30));
        }
        LEVEL_L.store(0, Ordering::Relaxed);
        LEVEL_R.store(0, Ordering::Relaxed);
        RUNNING.store(false, Ordering::Relaxed);
    }

    pub fn level() -> [f32; 2] {
        LAST_ASK.store(now_ms(), Ordering::Relaxed);
        if !RUNNING.swap(true, Ordering::Relaxed) {
            std::thread::spawn(meter_loop);
        }
        [
            f32::from_bits(LEVEL_L.load(Ordering::Relaxed)),
            f32::from_bits(LEVEL_R.load(Ordering::Relaxed)),
        ]
    }
}

/// Bài đang phát trên máy (None nếu không có trình phát nào).
#[tauri::command]
pub async fn media_get(with_thumb: bool) -> Result<Option<MediaInfo>, String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || imp::get(with_thumb))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = with_thumb;
        Ok(None)
    }
}

/// Điều khiển trình phát: "toggle" | "next" | "prev".
#[tauri::command]
pub async fn media_control(action: String) -> Result<(), String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(move || imp::control(&action))
            .await
            .map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    {
        let _ = action;
        Ok(())
    }
}

/// Tạm dừng mọi trình phát trên máy (Spotify, YouTube…) trước khi phát bài mẫu.
#[tauri::command]
pub async fn media_pause_all() -> Result<u32, String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(imp::pause_all).await.map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    Ok(0)
}

/// Phát tiếp những trình phát đã bị tạm dừng.
#[tauri::command]
pub async fn media_resume() -> Result<(), String> {
    #[cfg(windows)]
    {
        tauri::async_runtime::spawn_blocking(imp::resume_paused).await.map_err(|e| e.to_string())?
    }
    #[cfg(not(windows))]
    Ok(())
}

/// Mức đỉnh đầu ra hiện tại [trái, phải], 0..1.
#[tauri::command]
pub fn media_level() -> [f32; 2] {
    #[cfg(windows)]
    {
        imp::level()
    }
    #[cfg(not(windows))]
    {
        [0.0, 0.0]
    }
}
