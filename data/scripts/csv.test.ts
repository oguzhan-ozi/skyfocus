import { describe, expect, it } from 'vitest';
import { parseCsv } from './csv.ts';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, embedded commas/newlines, empty fields and CRLF', () => {
    const csv = 'a,b,c\r\n1,"x, ""y""",\r\n2,"multi\nline",z';
    expect(parseCsv(csv)).toEqual([
      { a: '1', b: 'x, "y"', c: '' },
      { a: '2', b: 'multi\nline', c: 'z' },
    ]);
  });

  it('ignores a trailing newline', () => {
    expect(parseCsv('a\n1\n')).toEqual([{ a: '1' }]);
  });
});
