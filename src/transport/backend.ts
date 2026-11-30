/**
 * Lớp "nguồn thiết bị" chung cho hai môi trường:
 * - desktop (Tauri + hidapi): liệt kê trực tiếp, không cần người dùng cấp quyền, tự kết nối lại được;
 * - trình duyệt (WebHID): phải chọn thiết bị qua hộp thoại, mất quyền khi thiết bị khởi động lại.
 * App chỉ làm việc với `DeviceEntry` + `HidTransport`.
 */
import type { HidDeviceDescriptor, HidTransport } from './HidTransport';
import { describeTauriDevice, isTauri, listTauriDevices, TauriHidTransport, type TauriHidInfo } from './TauriHidTransport';
import { describeHidDevice, isWebHidSupported, listAuthorizedDevices, requestDevices, WebHidTransport } from './WebHidTransport';

/** Một dongle vật lý (có thể gồm nhiều interface/collection HID). */
export interface DeviceEntry {
  key: string;
  descriptor: HidDeviceDescriptor;
  /** Tạo transport cho từng interface (chưa mở). */
  makeTransports(): HidTransport[];
}

export interface HidBackend {
  readonly kind: 'tauri' | 'webhid' | 'none';
  /** Có dùng được HID không. */
  readonly available: boolean;
  /** Cần người dùng chọn thiết bị qua hộp thoại (WebHID). */
  readonly needsUserPick: boolean;
  /** Tự tìm lại thiết bị được sau khi nó khởi động lại (desktop). */
  readonly autoReconnect: boolean;
  list(): Promise<DeviceEntry[]>;
  /** WebHID: mở hộp thoại chọn. Desktop: như list(). */
  request(): Promise<DeviceEntry[]>;
  onDevicesChanged(cb: () => void): () => void;
}

const hex4 = (n: number) => n.toString(16).padStart(4, '0');

function mergeDescriptors(a: HidDeviceDescriptor, b: HidDeviceDescriptor): HidDeviceDescriptor {
  const u = (x: number[], y: number[]) => [...new Set([...x, ...y])].sort((p, q) => p - q);
  return { ...a, outputReportIds: u(a.outputReportIds, b.outputReportIds), inputReportIds: u(a.inputReportIds, b.inputReportIds) };
}

/** Gom interface theo (VID, PID, tên, serial) → 1 dongle. */
function group<T>(items: T[], describe: (t: T) => HidDeviceDescriptor, make: (t: T) => HidTransport): DeviceEntry[] {
  const map = new Map<string, { descriptor: HidDeviceDescriptor; items: T[] }>();
  for (const it of items) {
    const d = describe(it);
    const key = `${hex4(d.vendorId)}:${hex4(d.productId)}|${d.productName}|${d.serial ?? ''}`;
    const g = map.get(key);
    if (g) {
      g.items.push(it);
      g.descriptor = mergeDescriptors(g.descriptor, d);
    } else map.set(key, { descriptor: d, items: [it] });
  }
  return [...map.entries()].map(([key, g]) => ({ key, descriptor: g.descriptor, makeTransports: () => g.items.map(make) }));
}

class TauriBackend implements HidBackend {
  readonly kind = 'tauri' as const;
  readonly available = true;
  readonly needsUserPick = false;
  readonly autoReconnect = true;
  async list() {
    const infos = await listTauriDevices();
    return group<TauriHidInfo>(infos, describeTauriDevice, (i) => new TauriHidTransport(i));
  }
  request() {
    return this.list();
  }
  onDevicesChanged(cb: () => void) {
    let un: (() => void) | null = null;
    let cancelled = false;
    void import('@tauri-apps/api/event').then(({ listen }) =>
      listen('hid-devices-changed', () => cb()).then((u) => {
        if (cancelled) u();
        else un = u;
      }),
    );
    return () => {
      cancelled = true;
      un?.();
    };
  }
}

class WebHidBackend implements HidBackend {
  readonly kind = 'webhid' as const;
  readonly available = true;
  readonly needsUserPick = true;
  readonly autoReconnect = false;
  private toEntries(devs: HIDDevice[]) {
    return group<HIDDevice>(devs, describeHidDevice, (d) => new WebHidTransport(d));
  }
  async list() {
    return this.toEntries(await listAuthorizedDevices());
  }
  async request() {
    return this.toEntries(await requestDevices());
  }
  onDevicesChanged(cb: () => void) {
    navigator.hid.addEventListener('connect', cb);
    navigator.hid.addEventListener('disconnect', cb);
    return () => {
      navigator.hid.removeEventListener('connect', cb);
      navigator.hid.removeEventListener('disconnect', cb);
    };
  }
}

class NoBackend implements HidBackend {
  readonly kind = 'none' as const;
  readonly available = false;
  readonly needsUserPick = true;
  readonly autoReconnect = false;
  async list() {
    return [];
  }
  async request() {
    return [];
  }
  onDevicesChanged() {
    return () => {};
  }
}

export function createBackend(): HidBackend {
  if (isTauri()) return new TauriBackend();
  if (isWebHidSupported()) return new WebHidBackend();
  return new NoBackend();
}
