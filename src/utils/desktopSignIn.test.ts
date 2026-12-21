import { describe, expect, it } from 'vitest';
import { handoffFields, parseHandoffParams } from './desktopSignIn';

const CODE = 'a'.repeat(64);

describe('parseHandoffParams', () => {
  it('accepts the port and one-time code that the desktop app puts in the link', () => {
    expect(parseHandoffParams(`?port=51234&code=${CODE}`)).toEqual({ port: 51234, code: CODE });
    expect(parseHandoffParams(`port=1024&code=${'0123456789abcdef'.repeat(4)}`)).toEqual({
      port: 1024,
      code: '0123456789abcdef'.repeat(4),
    });
  });

  it.each([
    ['no parameters', ''],
    ['no code', '?port=51234'],
    ['no port', `?code=${CODE}`],
    ['a privileged port', `?port=80&code=${CODE}`],
    ['a port that is too big', `?port=70000&code=${CODE}`],
    ['a port with letters', `?port=12ab&code=${CODE}`],
    ['a decimal port', `?port=5123.5&code=${CODE}`],
    ['a negative port', `?port=-5&code=${CODE}`],
    ['a short code', '?port=51234&code=abcd'],
    ['a code with the wrong characters', `?port=51234&code=${'g'.repeat(64)}`],
    ['an upper-case code', `?port=51234&code=${'A'.repeat(64)}`],
    ['a code that is too long', `?port=51234&code=${'a'.repeat(65)}`],
    ['a repeated port', `?port=51234&port=80&code=${CODE}`],
  ])('refuses %s', (_name, search) => {
    expect(parseHandoffParams(search)).toBeNull();
  });
});

describe('handoffFields', () => {
  it('names exactly the fields the desktop app expects, with the lifetime in whole seconds', () => {
    expect(
      handoffFields(CODE, { token: 'ya29.x', expiresInMs: 3_599_000, scope: 'https://www.googleapis.com/auth/youtube.readonly' }),
    ).toEqual({
      code: CODE,
      access_token: 'ya29.x',
      expires_in: '3599',
      scope: 'https://www.googleapis.com/auth/youtube.readonly',
    });
  });

  it('never reports a lifetime of zero or less', () => {
    expect(handoffFields(CODE, { token: 't', expiresInMs: 0, scope: 's' }).expires_in).toBe('1');
    expect(handoffFields(CODE, { token: 't', expiresInMs: -50, scope: 's' }).expires_in).toBe('1');
  });
});
