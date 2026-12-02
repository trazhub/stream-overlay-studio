import { describe, expect, it } from 'vitest';
import { authorizeUrl, readRedirect } from './twitch';

const page = 'https://studio.example/studio.html';

describe('twitch sign-in', () => {
  it('asks for a token with no extra permissions', () => {
    const url = new URL(authorizeUrl('id1', page, 's1'));
    expect(url.origin + url.pathname).toBe('https://id.twitch.tv/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'id1',
      redirect_uri: page,
      response_type: 'token',
      scope: '',
      state: 's1',
    });
  });

  it('asks for the subscriber permission only when told to', () => {
    const url = new URL(authorizeUrl('id1', page, 's1', 'channel:read:subscriptions'));
    expect(url.searchParams.get('scope')).toBe('channel:read:subscriptions');
  });

  it('reads the token when the state matches', () => {
    expect(readRedirect(new URL(`${page}#access_token=abc&state=s1`), 's1')).toEqual({ token: 'abc' });
  });

  it('reports a cancelled sign-in', () => {
    const result = readRedirect(new URL(`${page}?error=access_denied&state=s1`), 's1');
    expect(result).toHaveProperty('error');
  });

  it.each([null, 'other'])('ignores a token when the expected state is %j', (state) => {
    expect(readRedirect(new URL(`${page}#access_token=abc&state=s1`), state)).toBeNull();
  });

  it('ignores an ordinary visit', () => {
    expect(readRedirect(new URL(page), 's1')).toBeNull();
  });
});
