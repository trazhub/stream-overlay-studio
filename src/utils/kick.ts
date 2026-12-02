/** Reads a channel's active subscriber count with Kick's public API. Needs a secret, so only the relay calls it. */

/** Accepts a channel name or a kick.com link to it. */
export function parseSlug(input: string): string | null {
  const text = input.trim().replace(/^(https?:\/\/)?(www\.)?kick\.com\//i, '');
  const slug = (text.split(/[/?#]/)[0] ?? '').replace(/^@/, '').toLowerCase();
  return /^[a-z0-9_-]{1,25}$/.test(slug) ? slug : null;
}

export class KickError extends Error {}

export interface KickCredentials {
  clientId: string;
  clientSecret: string;
}

let token: { value: string; expiresAt: number } | null = null;
let pendingToken: Promise<string> | null = null;

async function requestToken({ clientId, clientSecret }: KickCredentials, signal: AbortSignal): Promise<string> {
  const response = await fetch('https://id.kick.com/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
    signal,
  });
  let body: { access_token?: string; expires_in?: number };
  try {
    body = (await response.json()) as { access_token?: string; expires_in?: number };
  } catch {
    throw new KickError('Kick did not accept the app credentials.');
  }
  if (!response.ok || typeof body.access_token !== 'string' || !body.access_token) {
    throw new KickError('Kick did not accept the app credentials.');
  }
  // Renewed a minute early, with a minimum 30s lifetime to avoid tight loops.
  const ttlSec = Math.max(30, Number(body.expires_in ?? 3600) - 60);
  token = { value: body.access_token, expiresAt: Date.now() + ttlSec * 1000 };
  return token.value;
}

async function appToken(credentials: KickCredentials, signal: AbortSignal): Promise<string> {
  if (token && Date.now() < token.expiresAt) return token.value;
  if (!pendingToken) {
    pendingToken = requestToken(credentials, signal).finally(() => {
      pendingToken = null;
    });
  }
  return pendingToken;
}

export async function fetchKickCount(credentials: KickCredentials, slug: string, signal: AbortSignal): Promise<number> {
  const ask = async () =>
    fetch(`https://api.kick.com/public/v1/channels?slug=${encodeURIComponent(slug)}`, {
      headers: { Authorization: `Bearer ${await appToken(credentials, signal)}`, Accept: 'application/json' },
      signal,
    });
  let response = await ask();
  if (response.status === 401) {
    token = null;
    response = await ask();
  }
  if (!response.ok) throw new KickError(`Kick refused the request (${response.status}).`);
  let body: { data?: { active_subscribers_count?: unknown }[] };
  try {
    body = (await response.json()) as { data?: { active_subscribers_count?: unknown }[] };
  } catch {
    throw new KickError('Kick sent an unexpected response.');
  }
  const channel = body.data?.[0];
  if (!channel) throw new KickError('No Kick channel found with that name.');
  const count = channel.active_subscribers_count;
  if (typeof count !== 'number' || !Number.isFinite(count) || count < 0) {
    throw new KickError('Kick sent no subscriber count.');
  }
  return Math.floor(count);
}
