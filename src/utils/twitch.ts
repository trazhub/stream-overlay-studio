/** Twitch sign-in without a server (implicit grant), and follower and subscriber totals. */

/** Needed only for the subscriber total; followers need no permission. */
export const SUBSCRIBER_SCOPE = 'channel:read:subscriptions';

const AUTH = 'https://id.twitch.tv/oauth2';

export function authorizeUrl(clientId: string, redirectUri: string, state: string, scope = ''): string {
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'token',
    scope,
    state,
  });
  return `${AUTH}/authorize?${query}`;
}

export type Redirect = { token: string } | { error: string } | null;

/** Reads what Twitch added to the address. Anything without our own state value is ignored. */
export function readRedirect(url: URL, expectedState: string | null): Redirect {
  const hash = new URLSearchParams(url.hash.slice(1));
  const params = hash.has('access_token') ? hash : url.searchParams;
  if (!expectedState || params.get('state') !== expectedState) return null;
  const token = hash.get('access_token');
  if (token) return { token };
  return params.has('error') ? { error: 'Twitch sign-in was cancelled.' } : null;
}

export class TwitchAuthError extends Error {}

async function get<T>(url: string, headers: Record<string, string>, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { headers, signal });
  if (response.status === 401) throw new TwitchAuthError('Your Twitch sign-in expired. Connect again.');
  if (!response.ok) throw new Error(`Twitch answered ${response.status}`);
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error('Twitch sent an unexpected response');
  }
}

/** Twitch asks apps to run this at start and every hour. */
export async function validateToken(token: string, signal: AbortSignal) {
  const body = await get<{ user_id?: unknown; login?: unknown; scopes?: unknown }>(
    `${AUTH}/validate`,
    { Authorization: `OAuth ${token}` },
    signal,
  );
  if (typeof body.user_id !== 'string' || !body.user_id || typeof body.login !== 'string' || !body.login) {
    throw new TwitchAuthError('Your Twitch sign-in expired. Connect again.');
  }
  const scopes = Array.isArray(body.scopes) ? body.scopes.filter((s): s is string => typeof s === 'string') : null;
  return { user_id: body.user_id, login: body.login, scopes };
}

export async function fetchFollowerTotal(clientId: string, token: string, userId: string, signal: AbortSignal) {
  const body = await get<{ total?: unknown }>(
    `https://api.twitch.tv/helix/channels/followers?first=1&broadcaster_id=${encodeURIComponent(userId)}`,
    { Authorization: `Bearer ${token}`, 'Client-Id': clientId },
    signal,
  );
  if (typeof body.total !== 'number' || !Number.isFinite(body.total) || body.total < 0) {
    throw new Error('Twitch sent no follower total');
  }
  return Math.floor(body.total);
}

/** Only the channel's own sign-in, with SUBSCRIBER_SCOPE, can read this. */
export async function fetchSubscriberTotal(clientId: string, token: string, userId: string, signal: AbortSignal) {
  const body = await get<{ total?: unknown }>(
    `https://api.twitch.tv/helix/subscriptions?first=1&broadcaster_id=${encodeURIComponent(userId)}`,
    { Authorization: `Bearer ${token}`, 'Client-Id': clientId },
    signal,
  );
  if (typeof body.total !== 'number' || !Number.isFinite(body.total) || body.total < 0) {
    throw new Error('Twitch sent no subscriber total');
  }
  return Math.floor(body.total);
}

export function revokeToken(clientId: string, token: string): void {
  void fetch(`${AUTH}/revoke`, { method: 'POST', body: new URLSearchParams({ client_id: clientId, token }) }).catch(
    () => {},
  );
}
