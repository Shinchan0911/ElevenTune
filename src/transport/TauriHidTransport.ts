/**
 * Transport HID cho bản desktop (Tauri 2 + crate hidapi, xem src-tauri/src/hid.rs).
 * Cùng interface HidTransport với WebHidTransport — driver và UI không cần biết khác biệt.
 */
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import {
  HidError,
  type HidDeviceDescriptor,
  type HidTransport,
  type InputListener,
  type TrafficListener,
} from './HidTransport';

/** Thông tin thiết bị do Rust (`hid_list`) trả về. */
export interface TauriHidInfo {
  path: string;
  vendorId: number;
  productId: number;
  productName: string;
  serial: string | null;
  interfaceNumber: number;
  usagePage: number;
  usage: number;
  outputReportIds: number[];
  inputReportIds: number[];
}

export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function describeTauriDevice(d: TauriHidInfo): HidDeviceDescriptor {
  return {
    vendorId: d.vendorId,
    productId: d.productId,
    productName: d.productName,
    serial: d.serial,
    interfaceNumber: d.interfaceNumber,
    outputReportIds: d.outputReportIds,
    inputReportIds: d.inputReportIds,
  };
}

function errMsg(err: unknown): string {
  return typeof err === 'string' ? err : ((err as Error)?.message ?? String(err));
}

export async function listTauriDevices(): Promise<TauriHidInfo[]> {
  try {
    return await invoke<TauriHidInfo[]>('hid_list');
  } catch (err) {
    throw new HidError('open-failed', errMsg(err), err);
  }
}

export class TauriHidTransport implements HidTransport {
  readonly descriptor: HidDeviceDescriptor;
  private handle: number | null = null;
  private inputListeners = new Set<InputListener>();
  private trafficListeners = new Set<TrafficListener>();
  private disconnectListeners = new Set<() => void>();
  private unlisten: UnlistenFn[] = [];

  constructor(private readonly info: TauriHidInfo) {
    this.descriptor = describeTauriDevice(info);
  }

  get isOpen(): boolean {
    return this.handle !== null;
  }

  async open(): Promise<void> {
    if (this.handle !== null) return;
    // Đăng ký nghe TRƯỚC khi mở để không lỡ input report đầu tiên.
    this.unlisten.push(
      await listen<{ handle: number; reportId: number; data: number[] }>('hid-input', (e) => {
        if (e.payload.handle !== this.handle) return;
        const data = Uint8Array.from(e.payload.data);
        this.emitTraffic('rx', e.payload.reportId, data);
        for (const l of this.inputListeners) {
          try {
            l(e.payload.reportId, data);
          } catch (err) {
            console.error('[ElevenTune] input listener lỗi:', err);
          }
        }
      }),
    );
    this.unlisten.push(
      await listen<{ handle: number; error: string }>('hid-closed', (e) => {
        if (e.payload.handle !== this.handle) return;
        this.handle = null;
        for (const l of this.disconnectListeners) l();
      }),
    );
    try {
      this.handle = await invoke<number>('hid_open', { path: this.info.path });
    } catch (err) {
      this.dropListeners();
      throw new HidError('open-failed', errMsg(err), err);
    }
  }

  async close(): Promise<void> {
    const h = this.handle;
    this.handle = null;
    this.dropListeners();
    if (h !== null) {
      try {
        await invoke('hid_close', { handle: h });
      } catch (err) {
        console.warn('[ElevenTune] Đóng thiết bị lỗi:', err);
      }
    }
  }

  private dropListeners() {
    this.unlisten.forEach((u) => u());
    this.unlisten = [];
  }

  async sendReport(reportId: number, data: Uint8Array): Promise<void> {
    if (this.handle === null) throw new HidError('not-open', 'Thiết bị chưa được mở.');
    this.emitTraffic('tx', reportId, data);
    try {
      await invoke('hid_write', { handle: this.handle, reportId, data: Array.from(data) });
    } catch (err) {
      throw new HidError('send-failed', errMsg(err), err);
    }
  }

  receive(match?: (reportId: number, data: Uint8Array) => boolean, timeoutMs = 1000): Promise<{ reportId: number; data: Uint8Array }> {
    return new Promise((resolve, reject) => {
      const off = this.onInput((reportId, data) => {
        if (match && !match(reportId, data)) return;
        clearTimeout(timer);
        off();
        resolve({ reportId, data });
      });
      const timer = setTimeout(() => {
        off();
        reject(new HidError('timeout', `Thiết bị không trả lời sau ${timeoutMs} ms.`));
      }, timeoutMs);
    });
  }

  onInput(listener: InputListener): () => void {
    this.inputListeners.add(listener);
    return () => this.inputListeners.delete(listener);
  }

  onTraffic(listener: TrafficListener): () => void {
    this.trafficListeners.add(listener);
    return () => this.trafficListeners.delete(listener);
  }

  onDisconnect(listener: () => void): () => void {
    this.disconnectListeners.add(listener);
    return () => this.disconnectListeners.delete(listener);
  }

  private emitTraffic(direction: 'tx' | 'rx', reportId: number, data: Uint8Array) {
    const t = { direction, reportId, data: data.slice(), time: performance.now() };
    for (const l of this.trafficListeners) l(t);
  }
}
