/**
 * Bài nhạc mẫu cho công cụ A/B: "Funkorama" — Kevin MacLeod (incompetech.com), giấy phép CC BY 4.0
 * (cho phép dùng thương mại, bắt buộc ghi công — dòng credit hiện dưới trình phát).
 * Mặc định phát trực tuyến từ incompetech khi người dùng bấm phát (không nhúng 8 MB vào bộ cài).
 * Muốn chạy offline: đặt file vào src/assets/sample/ (đuôi .mp3) — app tự dùng file đó.
 */
const files = import.meta.glob<string>('../assets/sample/*.mp3', { eager: true, query: '?url', import: 'default' });
const bundled = Object.values(files)[0] as string | undefined;

export const SAMPLE = {
  src: bundled ?? 'https://incompetech.com/music/royalty-free/mp3-royaltyfree/Funkorama.mp3',
  remote: !bundled,
  title: 'Funkorama',
  artist: 'Kevin MacLeod',
  credit: '"Funkorama" Kevin MacLeod (incompetech.com) · CC BY 4.0',
};
