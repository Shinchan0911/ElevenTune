/**
 * Kho preset local. Dùng IndexedDB (không giới hạn số lượng); trình duyệt chặn IndexedDB thì
 * dùng localStorage. Mọi thao tác bọc try/catch và ném lỗi có thông điệp rõ ràng.
 */
import { AppError } from '../i18n/errors';
import { sanitizePreset, type Preset } from './model';

export interface PresetStore {
  readonly kind: 'indexeddb' | 'localstorage' | 'memory';
  list(): Promise<Preset[]>;
  put(p: Preset): Promise<void>;
  remove(id: string): Promise<void>;
}

const DB_NAME = 'eleventune';
const STORE = 'presets';
const LS_KEY = 'eleventune.presets';

export interface KeyValueStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

/** Lưu cả thư viện trong 1 khoá (localStorage hoặc bộ nhớ). */
export class KvPresetStore implements PresetStore {
  constructor(
    private readonly kv: KeyValueStore,
    readonly kind: 'localstorage' | 'memory' = 'localstorage',
  ) {}

  private readAll(): Preset[] {
    try {
      const raw = this.kv.getItem(LS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr.map(sanitizePreset).filter((p): p is Preset => p !== null) : [];
    } catch (err) {
      console.warn('[ElevenTune] Thư viện preset trong localStorage bị hỏng:', err);
      return [];
    }
  }

  private writeAll(list: Preset[]) {
    try {
      this.kv.setItem(LS_KEY, JSON.stringify(list));
    } catch (err) {
      throw new AppError('err.storeFull', { msg: (err as Error).message });
    }
  }

  async list() {
    return this.readAll();
  }
  async put(p: Preset) {
    const all = this.readAll().filter((x) => x.id !== p.id);
    all.push(p);
    this.writeAll(all);
  }
  async remove(id: string) {
    this.writeAll(this.readAll().filter((x) => x.id !== id));
  }
}

class IdbPresetStore implements PresetStore {
  readonly kind = 'indexeddb' as const;
  constructor(private readonly db: IDBDatabase) {}

  private tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      try {
        const t = this.db.transaction(STORE, mode);
        const req = run(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(new Error(`IndexedDB lỗi: ${req.error?.message ?? 'không rõ'}`));
      } catch (err) {
        reject(new Error(`IndexedDB lỗi: ${(err as Error).message}`));
      }
    });
  }

  async list() {
    const all = await this.tx<unknown[]>('readonly', (s) => s.getAll());
    return all.map(sanitizePreset).filter((p): p is Preset => p !== null);
  }
  async put(p: Preset) {
    await this.tx('readwrite', (s) => s.put(JSON.parse(JSON.stringify(p))));
  }
  async remove(id: string) {
    await this.tx('readwrite', (s) => s.delete(id));
  }
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB bị chặn'));
  });
}

class MemKv implements KeyValueStore {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
}

/** Mở kho tốt nhất có thể: IndexedDB → localStorage → bộ nhớ (mất khi đóng trang). */
export async function createPresetStore(): Promise<PresetStore> {
  try {
    if (typeof indexedDB !== 'undefined') return new IdbPresetStore(await openIdb());
  } catch (err) {
    console.warn('[ElevenTune] Không mở được IndexedDB, dùng localStorage:', err);
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.getItem(LS_KEY);
      return new KvPresetStore(localStorage);
    }
  } catch {
    /* bị chặn */
  }
  return new KvPresetStore(new MemKv(), 'memory');
}
