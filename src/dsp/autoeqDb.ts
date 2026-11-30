/**
 * Cơ sở dữ liệu AutoEq (github.com/jaakkopasanen/AutoEq, mã MIT): danh sách tai nghe + số đo đáp tần
 * và các đường mục tiêu Harman. Chỉ tải khi người dùng mở AutoEQ và tìm tai nghe — app không đóng gói số đo.
 * Số đo thuộc về người đo (oratory1990, crinacle, Rtings, …) — luôn ghi rõ nguồn trên giao diện.
 */
import { AppError } from '../i18n/errors';
import { parseFrCsv, type FrPoint } from './autoeq';

export const AUTOEQ_RAW = 'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master';

export type Form = 'in-ear' | 'over-ear' | 'earbud';

export interface DbEntry {
  name: string;
  /** Người đo, ví dụ "oratory1990". */
  source: string;
  /** Giàn đo (nếu có), ví dụ "711". */
  rig: string;
  form: Form;
  /** Đường dẫn thư mục trong results/, chưa mã hoá, ví dụ "oratory1990/in-ear/Moondrop Aria". */
  path: string;
}

const LINE = /^- \[(.+?)\]\(\.\/(.+?)\) by (.+?)(?: on (.+))?$/;

function formOf(folder: string): Form {
  const f = folder.toLowerCase();
  if (f.includes('earbud')) return 'earbud';
  if (f.includes('in-ear')) return 'in-ear';
  return 'over-ear';
}

/** Đọc results/INDEX.md: mỗi dòng "- [Tên](./nguồn/thư mục/Tên) by nguồn [on giàn đo]". */
export function parseIndex(md: string): DbEntry[] {
  const out: DbEntry[] = [];
  for (const raw of md.split(/\r?\n/)) {
    const m = LINE.exec(raw.trim());
    if (!m) continue;
    let path: string;
    try {
      path = decodeURIComponent(m[2]);
    } catch {
      continue;
    }
    const parts = path.split('/');
    if (parts.length < 3) continue;
    out.push({ name: m[1], source: m[3].trim(), rig: (m[4] ?? '').trim(), form: formOf(parts[1]), path });
  }
  return out;
}

const enc = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** URL file CSV kết quả (cột frequency, raw, …) của một tai nghe. */
export function measurementUrl(e: DbEntry): string {
  return `${AUTOEQ_RAW}/results/${enc(e.path)}/${encodeURIComponent(e.path.split('/').pop() ?? e.name)}.csv`;
}

/** Tìm theo tên (mọi từ đều phải khớp). Ưu tiên tên bắt đầu bằng từ khoá, rồi tên ngắn. */
export function searchEntries(list: DbEntry[], query: string, limit = 40): DbEntry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const hits: { e: DbEntry; score: number }[] = [];
  for (const e of list) {
    const n = e.name.toLowerCase();
    if (!words.every((w) => n.includes(w))) continue;
    hits.push({ e, score: (n.startsWith(words[0]) ? 0 : 1000) + n.length });
  }
  hits.sort((a, b) => a.score - b.score);
  return hits.slice(0, limit).map((h) => h.e);
}

export interface DbTarget {
  id: string;
  /** Tên file trong targets/ (không đuôi). */
  file: string;
  forms: Form[];
}

/** Mọi đường mục tiêu trong targets/ của AutoEq (bỏ các file không phải mục tiêu: delta, chuyển đổi, zero). */
export const DB_TARGETS: DbTarget[] = [
  { id: 'AutoEq in-ear', file: 'AutoEq in-ear', forms: [] },
  { id: 'Diffuse field 5128 -1dB per octave', file: 'Diffuse field 5128 -1dB per octave', forms: [] },
  { id: 'Diffuse field 5128', file: 'Diffuse field 5128', forms: [] },
  { id: 'Diffuse field GRAS KEMAR', file: 'Diffuse field GRAS KEMAR', forms: [] },
  { id: 'Diffuse field ISO 11904-1', file: 'Diffuse field ISO 11904-1', forms: [] },
  { id: 'HMS II.3 AutoEq in-ear', file: 'HMS II.3 AutoEq in-ear', forms: [] },
  { id: 'HMS II.3 Harman in-ear 2019 without bass', file: 'HMS II.3 Harman in-ear 2019 without bass', forms: [] },
  { id: 'HMS II.3 Harman over-ear 2018 without bass', file: 'HMS II.3 Harman over-ear 2018 without bass', forms: [] },
  { id: 'Harman in-ear 2016 without bass', file: 'Harman in-ear 2016 without bass', forms: [] },
  { id: 'Harman in-ear 2016', file: 'Harman in-ear 2016', forms: [] },
  { id: 'Harman in-ear 2017-1 without bass', file: 'Harman in-ear 2017-1 without bass', forms: [] },
  { id: 'Harman in-ear 2017-1', file: 'Harman in-ear 2017-1', forms: [] },
  { id: 'Harman in-ear 2017-2 without bass', file: 'Harman in-ear 2017-2 without bass', forms: [] },
  { id: 'Harman in-ear 2017-2', file: 'Harman in-ear 2017-2', forms: [] },
  { id: 'Harman in-ear 2019 without bass', file: 'Harman in-ear 2019 without bass', forms: [] },
  { id: 'Harman in-ear 2019', file: 'Harman in-ear 2019', forms: ['in-ear', 'earbud'] },
  { id: 'Harman loudspeaker in-room flat 2013', file: 'Harman loudspeaker in-room flat 2013', forms: [] },
  { id: 'Harman over-ear 2013 without bass', file: 'Harman over-ear 2013 without bass', forms: [] },
  { id: 'Harman over-ear 2013', file: 'Harman over-ear 2013', forms: [] },
  { id: 'Harman over-ear 2015 without bass', file: 'Harman over-ear 2015 without bass', forms: [] },
  { id: 'Harman over-ear 2015', file: 'Harman over-ear 2015', forms: [] },
  { id: 'Harman over-ear 2018 without bass', file: 'Harman over-ear 2018 without bass', forms: [] },
  { id: 'Harman over-ear 2018', file: 'Harman over-ear 2018', forms: ['over-ear'] },
  { id: 'Headphone.com Legacy AutoEq in-ear', file: 'Headphone.com Legacy AutoEq in-ear', forms: [] },
  { id: 'Headphone.com Legacy Harman in-ear 2019 without bass', file: 'Headphone.com Legacy Harman in-ear 2019 without bass', forms: [] },
  { id: 'Headphone.com Legacy Harman in-ear 2019', file: 'Headphone.com Legacy Harman in-ear 2019', forms: [] },
  { id: 'Headphone.com Legacy Harman over-ear 2018 without bass', file: 'Headphone.com Legacy Harman over-ear 2018 without bass', forms: [] },
  { id: 'Headphone.com Legacy Harman over-ear 2018', file: 'Headphone.com Legacy Harman over-ear 2018', forms: [] },
  { id: 'Headphone.com Legacy SBAF-Serious', file: 'Headphone.com Legacy SBAF-Serious', forms: [] },
  { id: 'Innerfidelity 2016', file: 'Innerfidelity 2016', forms: [] },
  { id: 'Innerfidelity 2017', file: 'Innerfidelity 2017', forms: [] },
  { id: 'Innerfidelity AutoEq in-ear', file: 'Innerfidelity AutoEq in-ear', forms: [] },
  { id: 'Innerfidelity Harman in-ear 2019 without bass', file: 'Innerfidelity Harman in-ear 2019 without bass', forms: [] },
  { id: 'Innerfidelity Harman in-ear 2019', file: 'Innerfidelity Harman in-ear 2019', forms: [] },
  { id: 'Innerfidelity Harman over-ear 2018 without bass', file: 'Innerfidelity Harman over-ear 2018 without bass', forms: [] },
  { id: 'Innerfidelity Harman over-ear 2018', file: 'Innerfidelity Harman over-ear 2018', forms: [] },
  { id: 'Innerfidelity SBAF Serious', file: 'Innerfidelity SBAF Serious', forms: [] },
  { id: 'JM-1 with Harman filters', file: 'JM-1 with Harman filters', forms: [] },
  { id: 'JM-1 with Harman treble filter', file: 'JM-1 with Harman treble filter', forms: [] },
  { id: 'LMG 5128 0.6 without bass', file: 'LMG 5128 0.6 without bass', forms: [] },
  { id: 'LMG 5128 0.6', file: 'LMG 5128 0.6', forms: [] },
  { id: 'Rtings AutoEq in-ear', file: 'Rtings AutoEq in-ear', forms: [] },
  { id: 'Rtings Harman in-ear 2019 without bass', file: 'Rtings Harman in-ear 2019 without bass', forms: [] },
  { id: 'Rtings Harman in-ear 2019', file: 'Rtings Harman in-ear 2019', forms: [] },
  { id: 'Rtings Harman over-ear 2018 without bass', file: 'Rtings Harman over-ear 2018 without bass', forms: [] },
  { id: 'Rtings Harman over-ear 2018', file: 'Rtings Harman over-ear 2018', forms: [] },
  { id: 'Rtings SBAF-Serious', file: 'Rtings SBAF-Serious', forms: [] },
  { id: 'crinacle EARS + 711 Harman over-ear 2018 without bass', file: 'crinacle EARS + 711 Harman over-ear 2018 without bass', forms: [] },
  { id: 'crinacle EARS + 711 Harman over-ear 2018', file: 'crinacle EARS + 711 Harman over-ear 2018', forms: [] },
  { id: 'oratory1990 in-ear without bass', file: 'oratory1990 in-ear without bass', forms: [] },
  { id: 'oratory1990 in-ear', file: 'oratory1990 in-ear', forms: [] },
  { id: 'oratory1990 optimum hifi over-ear', file: 'oratory1990 optimum hifi over-ear', forms: [] },
];

export const targetUrl = (t: DbTarget) => `${AUTOEQ_RAW}/targets/${encodeURIComponent(t.file)}.csv`;

// ------------------------------------------------------------------ tải + bộ nhớ đệm

const CACHE_KEY = 'eleventune.autoeqIndex';
const CACHE_DAYS = 7;
let memIndex: DbEntry[] | null = null;
const memCsv = new Map<string, FrPoint[]>();

async function fetchText(url: string): Promise<string> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch {
    throw new AppError('err.net');
  }
  if (res.status === 404) throw new AppError('err.measMissing');
  if (!res.ok) throw new AppError('err.http', { status: res.status });
  return res.text();
}

/** Danh sách tai nghe (lưu đệm 7 ngày trong máy). */
export async function loadIndex(force = false): Promise<DbEntry[]> {
  if (memIndex && !force) return memIndex;
  if (!force) {
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_KEY) ?? 'null') as { at: number; list: DbEntry[] } | null;
      if (c && Date.now() - c.at < CACHE_DAYS * 864e5 && Array.isArray(c.list) && c.list.length > 100) return (memIndex = c.list);
    } catch {
      /* đệm hỏng → tải lại */
    }
  }
  const list = parseIndex(await fetchText(`${AUTOEQ_RAW}/results/INDEX.md`));
  if (list.length === 0) throw new AppError('err.badIndex');
  memIndex = list;
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), list }));
  } catch {
    /* đầy bộ nhớ → chỉ giữ trong phiên */
  }
  return list;
}

async function loadCsv(url: string): Promise<FrPoint[]> {
  const hit = memCsv.get(url);
  if (hit) return hit;
  const pts = parseFrCsv(await fetchText(url));
  memCsv.set(url, pts);
  return pts;
}

export const loadMeasurement = (e: DbEntry) => loadCsv(measurementUrl(e));
export const loadTarget = (t: DbTarget) => loadCsv(targetUrl(t));
