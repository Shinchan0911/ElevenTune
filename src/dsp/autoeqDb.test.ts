import { describe, expect, it } from 'vitest';
import { measurementUrl, parseIndex, searchEntries, targetUrl, DB_TARGETS } from './autoeqDb';

const MD = `# Index
- [AKG K240 MKII](./oratory1990/over-ear/AKG%20K240%20MKII) by oratory1990
- [7Hz Salnotes Zero](./crinacle/711%20in-ear/7Hz%20Salnotes%20Zero) by crinacle on 711
- [Moondrop Aria](./oratory1990/in-ear/Moondrop%20Aria) by oratory1990
- [Apple AirPods (1st gen)](./Rtings/earbud/Apple%20AirPods%20(1st%20gen)) by Rtings
not a line
`;

describe('AutoEq INDEX.md', () => {
  const list = parseIndex(MD);

  it('đọc tên, nguồn, giàn đo, kiểu tai nghe', () => {
    expect(list).toHaveLength(4);
    expect(list[0]).toEqual({ name: 'AKG K240 MKII', source: 'oratory1990', rig: '', form: 'over-ear', path: 'oratory1990/over-ear/AKG K240 MKII' });
    expect(list[1]).toMatchObject({ source: 'crinacle', rig: '711', form: 'in-ear' });
    expect(list[3].form).toBe('earbud');
  });

  it('URL số đo được mã hoá đúng', () => {
    expect(measurementUrl(list[2])).toBe(
      'https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/results/oratory1990/in-ear/Moondrop%20Aria/Moondrop%20Aria.csv',
    );
    expect(measurementUrl(list[3])).toContain('/Apple%20AirPods%20(1st%20gen).csv');
    expect(targetUrl(DB_TARGETS.find((x) => x.id === 'Harman in-ear 2019')!)).toBe('https://raw.githubusercontent.com/jaakkopasanen/AutoEq/master/targets/Harman%20in-ear%202019.csv');
  });

  it('tìm theo nhiều từ, ưu tiên tên bắt đầu bằng từ khoá', () => {
    expect(searchEntries(list, 'aria moon').map((e) => e.name)).toEqual(['Moondrop Aria']);
    expect(searchEntries(list, '')).toEqual([]);
    expect(searchEntries(list, 'a')[0].name).toBe('AKG K240 MKII');
  });
});
