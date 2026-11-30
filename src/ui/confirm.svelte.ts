/**
 * Hộp xác nhận theo giao diện app (thay `confirm()` của trình duyệt).
 * `await ask({...})` → true khi người dùng bấm nút xác nhận.
 */
export interface AskOptions {
  title: string;
  message: string;
  /** Dòng lưu ý thêm (hiện nổi bật). */
  note?: string;
  /** Chữ trên nút xác nhận. */
  confirm: string;
  /** Hành động phá huỷ (xoá…) → nút màu đỏ. */
  danger?: boolean;
}

class ConfirmState {
  current = $state.raw<(AskOptions & { resolve: (v: boolean) => void }) | null>(null);

  ask(o: AskOptions): Promise<boolean> {
    this.current?.resolve(false);
    return new Promise((resolve) => (this.current = { ...o, resolve }));
  }

  answer(v: boolean) {
    const c = this.current;
    this.current = null;
    c?.resolve(v);
  }
}

export const confirmState = new ConfirmState();
export const ask = (o: AskOptions) => confirmState.ask(o);
