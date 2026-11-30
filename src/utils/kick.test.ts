import { describe, expect, it } from 'vitest';
import { parseSlug } from './kick';

describe('parseSlug', () => {
  it.each(['xqc', 'XQC', '@xqc', ' https://www.kick.com/xqc/videos '])('reads %j', (input) =>
    expect(parseSlug(input)).toBe('xqc'),
  );
  it.each(['', 'two words', 'https://example.com/xqc', 'a'.repeat(26)])('rejects %j', (input) =>
    expect(parseSlug(input)).toBeNull(),
  );
});
