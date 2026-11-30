/**
 * Phiên làm việc của công cụ (A/B theo sở thích, tìm tần số khó chịu): ghi EQ tạm vào slot USER (RAM),
 * nhớ EQ ban đầu để khôi phục khi huỷ. Không ghi flash — người dùng bấm "Lưu vào DAC" nếu muốn giữ.
 */
import type { Band } from '../drivers/types';
import { peakGain } from '../dsp/response';
import type { EqSnapshot } from '../presets/model';
import { app } from './app.svelte';

const snap = (pregain: number, bands: Band[]): EqSnapshot => ({ pregain, bands: bands.map((b) => ({ ...b })) });

class ToolSession {
  active = $state(false);
  private original: { presetId: number | null; eqEnabled: boolean; snap: EqSnapshot } | null = null;

  get ready(): boolean {
    return !!app.driver?.writeEq && !!app.eq && !app.readOnly && app.saving === null;
  }

  /** Bắt đầu: chuyển sang slot USER (nếu cần) để ghi realtime được. */
  async begin(): Promise<boolean> {
    const eq = app.eq;
    if (!this.ready || !eq) return false;
    this.original = { presetId: eq.presetId, eqEnabled: eq.eqEnabled, snap: snap(eq.pregain, eq.bands) };
    if (!app.eqEditable) await app.writeSnapshotToUser(this.original.snap);
    this.active = app.eqEditable;
    return this.active;
  }

  /**
   * Áp dụng ngay (RAM). Pregain tính sao cho mức đỉnh (đỉnh EQ + pregain) KHÔNG vượt mức đỉnh của EQ ban đầu:
   * các bản A/B có cùng mức đỉnh (so sánh công bằng) và không bao giờ to hơn lúc mở công cụ.
   */
  apply(bands: Band[]) {
    if (!this.active || !app.eqEditable || !this.original) return;
    const caps = app.driver?.capabilities;
    const fs = caps?.peq.designSampleRate ?? 192000;
    const o = this.original.snap;
    const ceiling = this.original.eqEnabled ? Math.min(0, o.pregain + Math.max(0, peakGain(o.bands, fs))) : 0;
    const pg = Math.floor((ceiling - Math.max(0, peakGain(bands, fs))) * 10 + 1e-6) / 10;
    app.applySnapshotLive(snap(Math.max(caps?.pregain.min ?? -24, pg), bands), false);
  }

  /** Giữ kết quả hiện tại (đã ở RAM). */
  finish() {
    this.active = false;
    this.original = null;
  }

  /** Huỷ: trả EQ về như trước khi mở công cụ. */
  async cancel() {
    const o = this.original;
    this.active = false;
    this.original = null;
    if (!o || !app.eq) return;
    if (app.eqEditable) app.applySnapshotLive(o.snap, false);
    if (o.presetId !== null && app.eq.presetId !== o.presetId) await app.selectPreset(o.presetId);
    if (!o.eqEnabled && app.eq?.eqEnabled) await app.setEqEnabled(false);
  }

  get currentBands(): Band[] {
    return app.eq?.bands.map((b) => ({ ...b })) ?? [];
  }
  get currentPregain(): number {
    return app.eq?.pregain ?? 0;
  }
}

export const tool = new ToolSession();
