/**
 * Trạng thái M5: thư viện preset, nhập/xuất, chia sẻ, undo/redo, A/B.
 * Tách khỏi app.svelte.ts cho gọn; gọi vào `app` để ghi xuống DAC.
 */
import { AppError } from '../i18n/errors';
import { errorText, t } from '../i18n/index.svelte';
import type { Band } from '../drivers/types';
import { fitBands, type FitResult } from '../dsp/reduce';
import { detectAndParse, nameFromFile } from '../presets/formats';
import { clampPregain, newId, PRESET_BANDS, type EqSnapshot, type Preset } from '../presets/model';
import { parseShareCode, type SharedEq } from '../presets/share';
import { createPresetStore, type PresetStore } from '../presets/store';
import { History } from '../util/history';
import { app } from './app.svelte';

export type ImportDraft =
  | {
      kind: 'eq';
      name: string;
      description: string;
      source: string;
      pregain: number;
      original: Band[];
      fit: FitResult;
      warnings: string[];
    }
  | { kind: 'json'; source: string; presets: Preset[] };

/** Giới hạn mặc định (JA11) khi chưa kết nối thiết bị. */
const DEFAULT_LIMITS = { freq: { min: 20, max: 20000 }, gain: { min: -12, max: 12, step: 0.1 }, q: { min: 0.1, max: 10, step: 0.01 } };
const DEFAULT_FS = 192000;

const snap = (pregain: number, bands: Band[]): EqSnapshot => ({ pregain, bands: bands.map((b) => ({ ...b })) });

const KEY_ACTIVE = 'eleventune.activePreset';

function lsGet(k: string): string | null {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}
function lsSet(k: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* bỏ qua: chỉ mất ghi nhớ preset */
  }
}

class PresetsState {
  list = $state.raw<Preset[]>([]);
  /** Preset người dùng chọn gần nhất — tự áp dụng khi mở app / cắm dongle. */
  activeId = $state<string | null>(lsGet(KEY_ACTIVE));
  private ready: Promise<void> = Promise.resolve();
  storeKind = $state<'indexeddb' | 'localstorage' | 'memory' | null>(null);
  importDraft = $state.raw<ImportDraft | null>(null);
  /** Hộp thoại chia sẻ. */
  shareTarget = $state.raw<{ name: string; description?: string; pregain: number; bands: Band[] } | null>(null);
  /** Hộp thoại "Lưu thành preset". */
  saveDialogOpen = $state(false);

  // undo/redo + A/B
  abActive = $state<'A' | 'B'>('A');
  abHasB = $state(false);
  private abOther: EqSnapshot | null = null;
  private history = new History<EqSnapshot>(100);
  private histVersion = $state(0);
  private histTimer: ReturnType<typeof setTimeout> | null = null;
  private store: PresetStore | null = null;

  init() {
    this.ready = this.load();
  }

  private async load() {
    try {
      this.store = await createPresetStore();
      this.storeKind = this.store.kind;
      await this.reload();
    } catch (err) {
      app.reportError(err);
    }
  }

  private async reload() {
    if (!this.store) return;
    const all = await this.store.list();
    this.list = all.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async put(p: Preset) {
    if (!this.store) throw new AppError('err.libNotReady');
    await this.store.put(p);
    await this.reload();
  }

  async saveCurrent(name: string, description: string) {
    const eq = app.eq;
    if (!eq) return;
    const now = Date.now();
    try {
      await this.put({
        id: newId(),
        name: name.trim() || 'Preset',
        description: description.trim(),
        pregain: clampPregain(eq.pregain),
        bands: eq.bands.map((b) => ({ ...b })),
        createdAt: now,
        updatedAt: now,
        source: 'local',
      });
      this.saveDialogOpen = false;
    } catch (err) {
      app.reportError(err);
    }
  }

  async updateMeta(id: string, name: string, description: string) {
    const p = this.list.find((x) => x.id === id);
    if (!p) return;
    try {
      await this.put({ ...p, name: name.trim() || p.name, description: description.trim(), updatedAt: Date.now() });
    } catch (err) {
      app.reportError(err);
    }
  }

  async remove(id: string) {
    if (this.activeId === id) this.setActive(null);
    try {
      await this.store?.remove(id);
      await this.reload();
    } catch (err) {
      app.reportError(err);
    }
  }

  // ------------------------------------------------------------------ nhập

  private limits() {
    const c = app.driver?.capabilities.peq;
    return {
      fs: c?.designSampleRate ?? DEFAULT_FS,
      lim: c ? { freq: { min: c.freq.min, max: c.freq.max }, gain: c.gain, q: c.q } : DEFAULT_LIMITS,
    };
  }

  /** Đọc văn bản (file AutoEQ/APO/JSON hoặc dán) → mở hộp thoại xác nhận. */
  importText(text: string, filename = '', source = 'file') {
    try {
      const shared = parseShareCode(text);
      if (shared) {
        this.importShared(shared);
        return;
      }
      const r = detectAndParse(text);
      if (r.kind === 'json') {
        this.importDraft = { kind: 'json', source: filename || source, presets: r.presets };
        return;
      }
      const { fs, lim } = this.limits();
      const fit = fitBands(r.eq.bands, PRESET_BANDS, lim, fs);
      this.importDraft = {
        kind: 'eq',
        name: filename ? nameFromFile(filename) : t('imp.defaultName'),
        description: '',
        source: filename ? `autoeq:${filename}` : source,
        pregain: r.eq.pregain,
        original: r.eq.bands,
        fit,
        warnings: r.eq.warnings,
      };
    } catch (err) {
      app.reportError(filename ? new AppError('err.import', { name: filename, msg: errorText(err) }) : new AppError('err.importText', { msg: errorText(err) }));
    }
  }

  importShared(s: SharedEq) {
    const { fs, lim } = this.limits();
    this.importDraft = {
      kind: 'eq',
      name: s.name,
      description: s.description ?? '',
      source: 'link',
      pregain: s.pregain,
      original: s.bands,
      fit: fitBands(s.bands, PRESET_BANDS, lim, fs),
      warnings: [],
    };
  }

  /** Lưu bản nháp nhập vào thư viện; `apply` = áp dụng luôn xuống DAC. */
  async confirmImport(name: string, description: string, apply: boolean) {
    const d = this.importDraft;
    if (!d) return;
    try {
      if (d.kind === 'json') {
        for (const p of d.presets) await this.put(p);
        this.importDraft = null;
        if (apply && d.presets[0]) await this.apply(d.presets[0], { stay: true });
        return;
      }
      const now = Date.now();
      const p: Preset = {
        id: newId(),
        name: name.trim() || d.name,
        description: description.trim(),
        pregain: clampPregain(d.pregain),
        bands: d.fit.bands,
        createdAt: now,
        updatedAt: now,
        source: d.source,
      };
      await this.put(p);
      this.importDraft = null;
      if (apply) await this.apply(p, { stay: true });
    } catch (err) {
      app.reportError(err);
    }
  }

  // ------------------------------------------------------------------ áp dụng

  get canApply(): boolean {
    return !!app.driver?.writeEq && !!app.eq && !app.readOnly && app.saving === null;
  }

  setActive(id: string | null) {
    this.activeId = id;
    lsSet(KEY_ACTIVE, id);
  }

  /**
   * Preset khớp với EQ đang chạy trên DAC (so band, bỏ qua pregain vì "tự chống méo" có thể hạ nó).
   * Dùng để tô sáng "đang dùng" — đúng cả khi EQ bị đổi từ nơi khác.
   */
  get currentId(): string | null {
    const eq = app.eq;
    if (!eq || !app.eqEditable) return null;
    const same = (p: Preset) =>
      p.bands.length === eq.bands.length &&
      p.bands.every((b, i) => {
        const c = eq.bands[i];
        return c.type === b.type && Math.abs(c.freq - b.freq) <= Math.max(1, b.freq * 0.01) && Math.abs(c.gain - b.gain) < 0.11 && Math.abs(c.q - b.q) < 0.021;
      });
    const active = this.list.find((p) => p.id === this.activeId);
    if (active && same(active)) return active.id;
    return this.list.find(same)?.id ?? null;
  }

  /** Chờ thư viện tải xong. */
  whenReady(): Promise<void> {
    return this.ready;
  }

  /** Thoát app: trả DAC về EQ lúc app kết nối (RAM). */
  async onQuit() {
    await app.restoreStartup();
  }

  /**
   * Áp dụng preset xuống USER1 (RAM). Chưa lưu flash. Preset trong thư viện → ghi nhớ làm preset đang chọn.
   * `silent`: do app tự áp (theo ứng dụng / khi thoát) — không báo lỗi khi chưa áp được.
   */
  async apply(p: { id?: string; pregain: number; bands: Band[] }, opts: { stay?: boolean; silent?: boolean } = {}) {
    if (!this.canApply) {
      if (!opts.silent) app.reportError(new AppError('err.needDevice'));
      return;
    }
    if (p.id && this.list.some((x) => x.id === p.id)) this.setActive(p.id);
    const s = snap(p.pregain, p.bands);
    if (app.eqEditable) {
      app.applySnapshotLive(s);
    } else {
      await app.writeSnapshotToUser(s);
    }
    if (!opts.stay) app.tab = 'eq';
    this.commitHistoryNow();
  }

  // ------------------------------------------------------------------ undo/redo

  /** Gọi sau khi đọc EQ từ DAC. */
  onEqLoaded(presetChanged: boolean) {
    const eq = app.eq;
    this.cancelHistoryTimer();
    this.history.reset(eq && app.eqEditable ? snap(eq.pregain, eq.bands) : null);
    this.histVersion++;
    if (presetChanged) this.resetAB();
  }

  /** Gọi sau mỗi chỉnh sửa; gộp các thay đổi liên tiếp (kéo) thành 1 bước. */
  scheduleHistory() {
    this.cancelHistoryTimer();
    this.histTimer = setTimeout(() => this.commitHistoryNow(), 400);
  }

  private cancelHistoryTimer() {
    if (this.histTimer) clearTimeout(this.histTimer);
    this.histTimer = null;
  }

  commitHistoryNow() {
    this.cancelHistoryTimer();
    const eq = app.eq;
    if (!eq || !app.eqEditable) return;
    if (this.history.push(snap(eq.pregain, eq.bands))) this.histVersion++;
  }

  get canUndo() {
    void this.histVersion;
    return app.eqEditable && (this.history.canUndo || this.histTimer !== null);
  }
  get canRedo() {
    void this.histVersion;
    return app.eqEditable && this.history.canRedo;
  }

  undo() {
    if (!app.eqEditable) return;
    if (this.histTimer) this.commitHistoryNow();
    const s = this.history.undo();
    if (!s) return;
    this.histVersion++;
    app.applySnapshotLive(s, false);
  }

  redo() {
    if (!app.eqEditable) return;
    const s = this.history.redo();
    if (!s) return;
    this.histVersion++;
    app.applySnapshotLive(s, false);
  }

  // ------------------------------------------------------------------ A/B

  resetAB() {
    this.abActive = 'A';
    this.abHasB = false;
    this.abOther = null;
  }

  /** Đổi giữa hai cấu hình A và B (lần đầu B = bản sao của A). Ghi realtime xuống DAC. */
  toggleAB() {
    const eq = app.eq;
    if (!eq || !app.eqEditable) return;
    this.commitHistoryNow();
    const current = snap(eq.pregain, eq.bands);
    const target = this.abOther ?? current;
    this.abOther = current;
    this.abActive = this.abActive === 'A' ? 'B' : 'A';
    this.abHasB = true;
    app.applySnapshotLive(target, false);
    this.commitHistoryNow();
  }
}

export const presets = new PresetsState();

// Đăng ký hook với app (undo/redo, A/B theo dõi chỉnh sửa và lần đọc EQ).
app.eqHooks = {
  loaded: (presetChanged) => presets.onEqLoaded(presetChanged),
  edited: () => presets.scheduleHistory(),
};
presets.init();
