/**
 * Lịch sử undo/redo dạng ảnh chụp. Bỏ qua ảnh trùng với ảnh hiện tại. Giới hạn số bước.
 */
export class History<T> {
  private stack: T[] = [];
  private index = -1;

  constructor(
    private readonly limit = 100,
    private readonly equal: (a: T, b: T) => boolean = (a, b) => JSON.stringify(a) === JSON.stringify(b),
  ) {}

  /** Bắt đầu lại với 1 trạng thái gốc (ví dụ khi đọc EQ từ DAC). */
  reset(initial: T | null) {
    this.stack = initial === null ? [] : [initial];
    this.index = this.stack.length - 1;
  }

  /** Ghi trạng thái mới; bỏ nhánh redo. Trả false nếu trùng trạng thái hiện tại. */
  push(state: T): boolean {
    if (this.index >= 0 && this.equal(this.stack[this.index], state)) return false;
    this.stack = this.stack.slice(0, this.index + 1);
    this.stack.push(state);
    if (this.stack.length > this.limit) this.stack.shift();
    this.index = this.stack.length - 1;
    return true;
  }

  get canUndo() {
    return this.index > 0;
  }
  get canRedo() {
    return this.index < this.stack.length - 1;
  }

  undo(): T | null {
    if (!this.canUndo) return null;
    this.index--;
    return this.stack[this.index];
  }

  redo(): T | null {
    if (!this.canRedo) return null;
    this.index++;
    return this.stack[this.index];
  }
}
