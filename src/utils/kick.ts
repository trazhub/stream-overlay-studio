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

async function appToken({ clientId, clientSecret }: KickCredentials, signal: AbortSignal): Promise<string> {
  if (token && Date.now() < token.expiresAt) return token.value;
  const response = await fetch('https://id.kick.com/oauth/token', {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret }),
    signal,
  });
  const body = (await response.json()) as { access_token?: string; expires_in?: number };
  if (!response.ok || !body.access_token) throw new KickError('Kick did not accept the app credentials.');
  // Renewed a minute early.
  token = { value: body.access_token, expiresAt: Date.now() + (Number(body.expires_in ?? 3600) - 60) * 1000 };
  return token.value;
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
  const body = (await response.json()) as { data?: { active_subscribers_count?: unknown }[] };
  const channel = body.data?.[0];
  if (!channel) throw new KickError('No Kick channel found with that name.');
  if (typeof channel.active_subscribers_count !== 'number') throw new KickError('Kick sent no subscriber count.');
  return channel.active_subscribers_count;
}
