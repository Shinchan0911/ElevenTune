import { describe, expect, it } from 'vitest';
import { LatestWins } from './latestWins';

describe('LatestWins', () => {
  it('chỉ gửi giá trị mới nhất cho mỗi khoá khi đang bận', async () => {
    const sent: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const q = new LatestWins<string>(0);
    q.schedule('a', async () => {
      sent.push('a1');
      await gate;
    });
    for (let i = 2; i <= 50; i++) q.schedule('a', async () => void sent.push(`a${i}`));
    q.schedule('b', async () => void sent.push('b1'));
    release();
    await q.flush();
    expect(sent).toEqual(['a1', 'a50', 'b1']);
  });

  it('giãn cách tối thiểu giữa các lệnh', async () => {
    let t = 0;
    const starts: number[] = [];
    const q = new LatestWins<number>(30, undefined, () => t, async (ms) => void (t += ms));
    q.schedule(1, async () => void starts.push(t));
    q.schedule(2, async () => void starts.push(t));
    q.schedule(3, async () => void starts.push(t));
    await q.flush();
    expect(starts).toEqual([0, 30, 60]);
  });

  it('lỗi một lệnh không chặn các lệnh sau', async () => {
    const errors: unknown[] = [];
    const sent: number[] = [];
    const q = new LatestWins<number>(0, (e) => errors.push(e));
    q.schedule(1, async () => {
      throw new Error('x');
    });
    q.schedule(2, async () => void sent.push(2));
    await q.flush();
    expect(errors).toHaveLength(1);
    expect(sent).toEqual([2]);
    expect(q.busy).toBe(false);
  });

  it('clear bỏ lệnh chưa chạy', async () => {
    const sent: number[] = [];
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const q = new LatestWins<number>(0);
    q.schedule(1, async () => {
      sent.push(1);
      await gate;
    });
    q.schedule(2, async () => void sent.push(2));
    q.clear();
    release();
    await q.flush();
    expect(sent).toEqual([1]);
  });
});
