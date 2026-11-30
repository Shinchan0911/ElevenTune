import { describe, expect, it } from 'vitest';
import { _dictsForTest as dicts, LOCALES } from './index.svelte';

describe('file ngôn ngữ', () => {
  it('có tiếng Việt và tiếng Anh, mỗi file có tên hiển thị', () => {
    expect(LOCALES.map((l) => l.code).sort()).toEqual(expect.arrayContaining(['en', 'vi']));
    for (const l of LOCALES) expect(dicts[l.code]._name).toBeTruthy();
  });

  it('tiếng Anh đủ mọi khoá của tiếng Việt và ngược lại', () => {
    const vi = Object.keys(dicts.vi).sort();
    const en = Object.keys(dicts.en).sort();
    expect(en).toEqual(vi);
  });

  it('giữ nguyên tham số {x} khi dịch', () => {
    const params = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const k of Object.keys(dicts.vi)) expect(params(dicts.en[k]), k).toBe(params(dicts.vi[k]));
  });
});
