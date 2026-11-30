/** Liên kết của dự án. Bản desktop mở bằng trình duyệt mặc định (lệnh Rust `open_url`, chỉ cho phép đúng repo). */
import { isTauri } from '../transport/TauriHidTransport';

export const REPO_URL = 'https://github.com/Shinchan0911/ElevenTune';
export const ISSUES_URL = `${REPO_URL}/issues`;
export const RELEASES_URL = `${REPO_URL}/releases`;

export async function openLink(url: string): Promise<void> {
  if (isTauri()) {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('open_url', { url });
  } else {
    window.open(url, '_blank', 'noopener');
  }
}
