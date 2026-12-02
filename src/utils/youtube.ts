/** Reads a channel's public subscriber count with the YouTube Data API (1 quota unit per call). */

/** Accepts a handle, a channel ID, or a youtube.com link to either. */
export function parseChannel(input: string): { forHandle: string } | { id: string } | null {
  const text = input.trim().replace(/^(https?:\/\/)?(www\.|m\.)?youtube\.com\//i, '');
  const first = text.replace(/^channel\//i, '').split(/[/?#]/)[0] ?? '';
  if (/^UC[\w-]{22}$/.test(first)) return { id: first };
  const handle = first.replace(/^@/, '');
  // Handles may contain letters from any script, digits, "_", "-", "." and a middle dot.
  return /^[\p{L}\p{M}\p{N}_.·-]{3,60}$/u.test(handle) ? { forHandle: `@${handle}` } : null;
}

export class YouTubeError extends Error {}

const REASONS: Record<string, string> = {
  quotaExceeded: "Today's free YouTube quota is used up. It resets at midnight Pacific time.",
  keyInvalid: 'YouTube says the API key is not valid.',
  accessNotConfigured: 'Enable "YouTube Data API v3" for this key in Google Cloud.',
  forbidden: "This key is not allowed here. Check the key's restrictions in Google Cloud.",
};

interface ApiResponse {
  items?: { statistics?: { subscriberCount?: string; hiddenSubscriberCount?: boolean } }[];
  error?: { message?: string; errors?: { reason?: string }[] };
}

export function readSubscriberCount(body: ApiResponse): number {
  if (body.error) {
    const reason = body.error.errors?.[0]?.reason ?? '';
    // Google reports a bad key as a generic "badRequest".
    const invalidKey = /api key not valid/i.test(body.error.message ?? '') ? REASONS.keyInvalid : undefined;
    throw new YouTubeError(invalidKey ?? REASONS[reason] ?? `YouTube refused the request (${reason || 'unknown reason'}).`);
  }
  const statistics = body.items?.[0]?.statistics;
  if (!statistics) throw new YouTubeError('No channel found with that handle or ID.');
  const count = Number(statistics.subscriberCount);
  if (statistics.hiddenSubscriberCount || !Number.isFinite(count) || count < 0) {
    throw new YouTubeError('This channel hides its subscriber count.');
  }
  return Math.floor(count);
}

export async function fetchSubscriberCount(apiKey: string, channel: string, signal: AbortSignal): Promise<number> {
  const target = parseChannel(channel);
  if (!target) throw new YouTubeError('Enter a handle such as @yourchannel, or a channel ID.');
  const query = new URLSearchParams({ part: 'statistics', key: apiKey, ...target });
  const response = await fetch(`https://www.googleapis.com/youtube/v3/channels?${query}`, { signal });
  let body: ApiResponse;
  try {
    body = (await response.json()) as ApiResponse;
  } catch {
    throw new YouTubeError(`YouTube sent an unexpected response (${response.status}).`);
  }
  if (!response.ok && !body.error) {
    throw new YouTubeError(`YouTube refused the request (${response.status}).`);
  }
  return readSubscriberCount(body);
}
