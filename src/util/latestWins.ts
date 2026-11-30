/**
 * Hàng đợi ghi realtime "giá trị mới nhất thắng" + throttle.
 *
 * Khi kéo đồ thị, mỗi khung hình tạo một lệnh ghi. Hàng đợi chỉ giữ lệnh MỚI NHẤT cho mỗi khoá
 * (ví dụ "band 2", "pregain"), chạy tuần tự, cách nhau tối thiểu `minIntervalMs` (~30 ms).
 * Nhờ vậy DAC không bị dội lệnh, và giá trị cuối cùng luôn được gửi.
 */
export class LatestWins<K> {
  private pending = new Map<K, () => Promise<void>>();
  private running: Promise<void> | null = null;
  private lastStart = -Infinity;

  constructor(
    private readonly minIntervalMs = 30,
    private readonly onError: (err: unknown) => void = (e) => console.error(e),
    private readonly now: () => number = () => performance.now(),
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  /** Đặt (hoặc thay) lệnh cho khoá `key`. */
  schedule(key: K, task: () => Promise<void>): void {
    this.pending.delete(key); // giữ thứ tự theo lần đặt gần nhất
    this.pending.set(key, task);
    if (!this.running) this.running = this.loop();
  }

  /** Bỏ mọi lệnh chưa chạy (ví dụ khi ngắt kết nối). */
  clear(): void {
    this.pending.clear();
  }

  get busy(): boolean {
    return this.running !== null;
  }

  /** Chờ tới khi mọi lệnh đã đặt chạy xong. */
  async flush(): Promise<void> {
    while (this.running) await this.running;
  }

  private async loop(): Promise<void> {
    try {
      while (this.pending.size > 0) {
        const [key, task] = this.pending.entries().next().value as [K, () => Promise<void>];
        this.pending.delete(key);
        const wait = this.lastStart + this.minIntervalMs - this.now();
        if (wait > 0) await this.sleep(wait);
        this.lastStart = this.now();
        try {
          await task();
        } catch (err) {
          this.onError(err);
        }
      }
    } finally {
      this.running = null;
    }
  }
}
