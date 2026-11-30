import { AppError } from '../i18n/errors';
import { isTauri } from '../transport/TauriHidTransport';
import { app } from './app.svelte';

/**
 * Lưu một chuỗi ra file.
 * - Desktop: hộp thoại "Save as" của Windows (lệnh Rust `save_text_file`).
 * - Trình duyệt: tải về thư mục Downloads.
 * Không gửi dữ liệu đi đâu.
 */
export async function downloadText(filename: string, text: string, mime = 'text/plain;charset=utf-8'): Promise<void> {
  if (isTauri()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke<string | null>('save_text_file', { defaultName: filename, contents: text });
    } catch (err) {
      app.reportError(new AppError('err.saveFile', { msg: typeof err === 'string' ? err : (err as Error).message }));
    }
    return;
  }
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
