/**
 * Free new-subscriber alerts: polls the signed-in channel's recent subscribers.
 *
 * YouTube only lists subscribers who made their subscriptions public, and there is no push
 * notification, so alerts arrive up to a poll interval late and private subscribers never alert.
 * The access token is passed in by the caller, kept in memory, and sent only in a request header.
 */

/** The narrowest scope YouTube accepts for listing a channel's subscribers. Read only. */
export const YT_SUBSCRIBER_SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';

export const POLL_MS = 60_000;
const MAX_BACKOFF_MS = 15 * 60_000;
const QUOTA_WAIT_MS = 30 * 60_000;
/** Most alerts raised from a single poll; a larger burst keeps only the newest. */
const MAX_PER_POLL = 5;
const MAX_REMEMBERED = 5000;

export interface Subscriber {
  /** The subscriber's public channel ID. */
  id: string;
  name: string;
}

export type SubscriberErrorKind = 'auth' | 'forbidden' | 'quota' | 'rate' | 'transient';

export class SubscriberApiError extends Error {
  constructor(
    readonly kind: SubscriberErrorKind,
    message: string,
  ) {
    super(message);
  }
}

interface ApiBody {
  items?: { subscriberSnippet?: { channelId?: unknown; title?: unknown } }[];
  error?: { errors?: { reason?: string }[] };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

const QUOTA_REASONS = new Set(['quotaExceeded', 'dailyLimitExceeded']);
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded']);

export function classifyFailure(status: number, body: { error?: { errors?: { reason?: string }[] } }): SubscriberApiError {
  const reason = body.error?.errors?.[0]?.reason ?? '';
  if (status === 401) {
    return new SubscriberApiError('auth', 'YouTube access ended. Connect YouTube again.');
  }
  if (status === 429 || RATE_REASONS.has(reason)) {
    return new SubscriberApiError('rate', 'YouTube is limiting requests. Slowing down.');
  }
  if (QUOTA_REASONS.has(reason)) {
    return new SubscriberApiError('quota', "Today's YouTube quota is used up. Waiting before trying again.");
  }
  if (status >= 500 || status === 408) return new SubscriberApiError('transient', `YouTube had a problem (${status}).`);
  return new SubscriberApiError(
    'forbidden',
    'YouTube would not share your subscribers. Connect again and allow read-only access to your YouTube account.',
  );
}

/** Newest first, as YouTube returns them. Only public subscriptions are visible. */
export async function fetchRecentSubscribers(
  token: string,
  signal: AbortSignal,
  fetchImpl: FetchLike = (url, init) => fetch(url, init),
): Promise<Subscriber[]> {
  const query = new URLSearchParams({
    part: 'subscriberSnippet',
    myRecentSubscribers: 'true',
    maxResults: '50',
  });
  let response: Response;
  try {
    response = await fetchImpl(`https://www.googleapis.com/youtube/v3/subscriptions?${query}`, {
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
  const subscribers: Subscriber[] = [];
  for (const item of body?.items ?? []) {
    const { channelId, title } = item.subscriberSnippet ?? {};
    if (typeof channelId === 'string' && channelId) {
      subscribers.push({ id: channelId, name: typeof title === 'string' ? title : '' });
    }
  }
  return subscribers;
}

export interface SubscriberTracker {
  readonly baselined: boolean;
  /** Takes a newest-first list; returns only subscribers not seen before, oldest first. */
  ingest: (list: readonly Subscriber[]) => Subscriber[];
  reset: () => void;
}

export function createSubscriberTracker(maxPerPoll: number = MAX_PER_POLL): SubscriberTracker {
  const seen = new Set<string>();
  let baselined = false;
  return {
    get baselined() {
      return baselined;
    },
    ingest(list) {
      // New subscribers sit at the top. Stop at the first one already seen: unseen entries below it
      // are older subscribers sliding into the 50-item window after someone left or went private.
      const known = list.findIndex((s) => seen.has(s.id));
      const fresh = baselined ? (known === -1 ? [...list] : list.slice(0, known)) : [];
      for (const s of list) seen.add(s.id);
      // Oldest entries leave first, so the set stays bounded on very long streams.
      while (seen.size > MAX_REMEMBERED) seen.delete(seen.values().next().value as string);
      baselined = true;
      return fresh.slice(0, maxPerPoll).reverse();
    },
    reset() {
      seen.clear();
      baselined = false;
    },
  };
}

export function backoffDelay(failures: number, kind?: SubscriberErrorKind): number {
  const delay = Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** Math.min(failures, 10));
  return kind === 'quota' ? Math.max(QUOTA_WAIT_MS, delay) : delay;
}

export interface PollerStatus {
  state: 'watching' | 'retrying';
  error: string;
  checkedAt: number | null;
  retryInMs: number;
}

interface PollerOptions {
  token: string;
  fetchSubscribers: (token: string, signal: AbortSignal) => Promise<Subscriber[]>;
  onAlert: (subscriber: Subscriber) => void;
  onStatus: (status: PollerStatus) => void;
  /** Called once when polling cannot continue without the user connecting again. */
  onAuthLost: (message: string) => void;
}

/** Starts polling now and returns a function that stops it. The first successful poll only baselines. */
export function startSubscriberPoller(options: PollerOptions): () => void {
  const { token, fetchSubscribers, onAlert, onStatus, onAuthLost } = options;
  const tracker = createSubscriberTracker();
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let checkedAt: number | null = null;

  const schedule = (delay: number) => {
    timer = setTimeout(() => void poll(), delay);
  };

  const poll = async () => {
    try {
      const list = await fetchSubscribers(token, abort.signal);
      if (abort.signal.aborted) return;
      failures = 0;
      checkedAt = Date.now();
      for (const subscriber of tracker.ingest(list)) onAlert(subscriber);
      onStatus({ state: 'watching', error: '', checkedAt, retryInMs: POLL_MS });
      schedule(POLL_MS);
    } catch (error) {
      if (abort.signal.aborted) return;
      const kind = error instanceof SubscriberApiError ? error.kind : 'transient';
      const message = error instanceof SubscriberApiError ? error.message : 'Could not check YouTube.';
      if (kind === 'auth' || kind === 'forbidden') {
        onAuthLost(message);
        return;
      }
      const retryInMs = backoffDelay(++failures, kind);
      onStatus({ state: 'retrying', error: message, checkedAt, retryInMs });
      schedule(retryInMs);
    }
  };

  void poll();
  return () => {
    abort.abort();
    clearTimeout(timer);
  };
}
