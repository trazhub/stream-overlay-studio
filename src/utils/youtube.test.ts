import { describe, expect, it } from 'vitest';
import { parseChannel, readSubscriberCount } from './youtube';

const id = 'UC' + 'a1_-'.repeat(5) + 'zz';

describe('parseChannel', () => {
  it.each(['@mychannel', 'mychannel', ' https://www.youtube.com/@mychannel/videos ', 'youtube.com/@mychannel?si=x'])(
    'reads a handle from %j',
    (input) => expect(parseChannel(input)).toEqual({ forHandle: '@mychannel' }),
  );

  it.each([id, `https://youtube.com/channel/${id}`])('reads a channel ID from %j', (input) =>
    expect(parseChannel(input)).toEqual({ id }),
  );

  it.each(['', '@', 'two words', 'https://example.com/@mychannel'])('rejects %j', (input) =>
    expect(parseChannel(input)).toBeNull(),
  );
});

describe('readSubscriberCount', () => {
  it('returns the count as a number', () => {
    expect(readSubscriberCount({ items: [{ statistics: { subscriberCount: '12300' } }] })).toBe(12300);
    expect(readSubscriberCount({ items: [{ statistics: { subscriberCount: '0' } }] })).toBe(0);
  });

  it('explains why there is no count', () => {
    expect(() => readSubscriberCount({})).toThrow('No channel found');
    expect(() => readSubscriberCount({ items: [{ statistics: { hiddenSubscriberCount: true } }] })).toThrow('hides');
    expect(() => readSubscriberCount({ error: { errors: [{ reason: 'quotaExceeded' }] } })).toThrow('quota');
    expect(() =>
      readSubscriberCount({ error: { message: 'API key not valid.', errors: [{ reason: 'badRequest' }] } }),
    ).toThrow('not valid');
  });
});
