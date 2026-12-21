/**
 * Which YouTube channel does the granted token belong to? Uses channels.list with mine=true, which the
 * existing read-only scope allows. It exists so the user can confirm alerts watch the channel they meant.
 */
import { cleanText } from './subscriberAlert';
import { classifyFailure, SubscriberApiError } from './youtubeSubscribers';

export interface Channel {
  id: string;
  title: string;
  /** Like @name, or empty if YouTube did not give one. */
  handle: string;
}

export type ChannelIdentity =
  | { kind: 'ok'; channel: Channel }
  /** The Google account has no YouTube channel. */
  | { kind: 'none' }
  /** More than one channel came back, so nothing can be said about which one is watched. */
  | { kind: 'ambiguous'; channels: Channel[] };

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

interface ApiBody {
  items?: { id?: unknown; snippet?: { title?: unknown; customUrl?: unknown } }[];
  error?: { errors?: { reason?: string }[] };
}

function toChannel(item: NonNullable<ApiBody['items']>[number]): Channel | null {
  if (typeof item.id !== 'string' || item.id.trim() === '') return null;
  const id = item.id.trim().slice(0, 80);
  const title = cleanText(typeof item.snippet?.title === 'string' ? item.snippet.title : '', 100) || id;
  const raw = cleanText(typeof item.snippet?.customUrl === 'string' ? item.snippet.customUrl : '', 100);
  return { id, title, handle: raw ? (raw.startsWith('@') ? raw : `@${raw}`) : '' };
}

export async function fetchChannelIdentity(
  token: string,
  signal: AbortSignal,
  fetchImpl: FetchLike = (url, init) => fetch(url, init),
): Promise<ChannelIdentity> {
  const query = new URLSearchParams({ part: 'snippet', mine: 'true' });
  let response: Response;
  try {
    response = await fetchImpl(`https://www.googleapis.com/youtube/v3/channels?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal,
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SubscriberApiError('transient', 'Could not reach YouTube.');
  }
  let body: ApiBody;
  try {
    body = (await response.json()) as ApiBody;
  } catch {
    if (!response.ok) throw classifyFailure(response.status, {});
    throw new SubscriberApiError('transient', 'YouTube sent an unexpected response.');
  }
  if (!response.ok) throw classifyFailure(response.status, body ?? {});
  const channels = (body?.items ?? []).map(toChannel).filter((c): c is Channel => c !== null);
  if (channels.length === 0) return { kind: 'none' };
  if (channels.length > 1) return { kind: 'ambiguous', channels };
  return { kind: 'ok', channel: channels[0]! };
}

export type Verdict = 'unknown' | 'match' | 'name-only' | 'mismatch' | 'unverifiable';

/** Reduces a pasted handle, channel link or ID to something comparable. */
function normalize(text: string): string {
  return text
    .trim()
    .replace(/^(https?:\/\/)?(www\.|m\.)?youtube\.com\//i, '')
    .replace(/^channel\//i, '')
    .split(/[/?#]/)[0]!
    .replace(/^@/, '')
    .toLowerCase();
}

/** Compares the signed-in channel with what the user expected. A name alone is only a weak match. */
export function verifyExpected(identity: ChannelIdentity, expected: string): Verdict {
  if (expected.trim() === '') return 'unknown';
  if (identity.kind !== 'ok') return 'unverifiable';
  const wanted = normalize(expected);
  if (wanted === '') return 'unknown';
  const { id, handle, title } = identity.channel;
  if (wanted === id.toLowerCase() || (handle !== '' && wanted === normalize(handle))) return 'match';
  return wanted === title.trim().toLowerCase() ? 'name-only' : 'mismatch';
}
