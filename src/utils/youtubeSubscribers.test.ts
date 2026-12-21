import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  backoffDelay,
  createSubscriberTracker,
  fetchRecentSubscribers,
  POLL_MS,
  startSubscriberPoller,
  SubscriberApiError,
  YT_SUBSCRIBER_SCOPE,
  type Subscriber,
} from './youtubeSubscribers';

const sub = (id: string, name = `Name ${id}`): Subscriber => ({ id, name });

function apiItem(channelId: string, title: string) {
  return { id: `sub-${channelId}`, subscriberSnippet: { channelId, title } };
}

function response(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}

describe('YT_SUBSCRIBER_SCOPE', () => {
  it('is the read-only YouTube scope', () => {
    expect(YT_SUBSCRIBER_SCOPE).toBe('https://www.googleapis.com/auth/youtube.readonly');
  });
});

describe('fetchRecentSubscribers', () => {
  const signal = new AbortController().signal;

  it('sends the token in a header, never in the URL, and asks for recent subscribers', async () => {
    const fetchImpl = vi.fn(async () => response({ items: [apiItem('UC1', 'Ann')] }));
    const result = await fetchRecentSubscribers('secret-token', signal, fetchImpl);
    expect(result).toEqual([{ id: 'UC1', name: 'Ann' }]);
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('secret-token');
    expect(url).not.toMatch(/access_token|key=/);
    expect(url).toContain('myRecentSubscribers=true');
    expect(url).toContain('part=subscriberSnippet');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-token');
  });

  it('skips subscribers without a channel', async () => {
    const fetchImpl = vi.fn(async () => response({ items: [{ id: 'x', subscriberSnippet: {} }, apiItem('UC2', 'Bo')] }));
    expect(await fetchRecentSubscribers('t', signal, fetchImpl)).toEqual([{ id: 'UC2', name: 'Bo' }]);
  });

  it('returns an empty list for a channel with no public subscribers', async () => {
    const fetchImpl = vi.fn(async () => response({}));
    expect(await fetchRecentSubscribers('t', signal, fetchImpl)).toEqual([]);
  });

  it.each([
    [401, {}, 'auth'],
    [403, { error: { errors: [{ reason: 'quotaExceeded' }] } }, 'quota'],
    [403, { error: { errors: [{ reason: 'forbidden' }] } }, 'forbidden'],
    [403, { error: { errors: [{ reason: 'insufficientPermissions' }] } }, 'forbidden'],
    [429, {}, 'rate'],
    [500, {}, 'transient'],
    [503, {}, 'transient'],
  ])('classifies HTTP %i %j as %s', async (status, body, kind) => {
    const fetchImpl = vi.fn(async () => response(body, status));
    await expect(fetchRecentSubscribers('t', signal, fetchImpl)).rejects.toMatchObject({ kind });
  });

  it('treats a dropped network as transient and keeps the token out of the message', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const error = await fetchRecentSubscribers('secret-token', signal, fetchImpl).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SubscriberApiError);
    expect(error).toMatchObject({ kind: 'transient' });
    expect(String((error as Error).message)).not.toContain('secret-token');
  });

  it('treats unreadable bodies as transient', async () => {
    const fetchImpl = vi.fn(async () => new Response('<html>', { status: 200 }));
    await expect(fetchRecentSubscribers('t', signal, fetchImpl)).rejects.toMatchObject({ kind: 'transient' });
  });
});

describe('createSubscriberTracker', () => {
  it('baselines the first poll so existing subscribers never alert', () => {
    const tracker = createSubscriberTracker();
    expect(tracker.ingest([sub('a'), sub('b')])).toEqual([]);
    expect(tracker.baselined).toBe(true);
  });

  it('alerts only for subscribers that appear after the baseline, oldest first', () => {
    const tracker = createSubscriberTracker();
    tracker.ingest([sub('a')]);
    // The API lists newest first.
    expect(tracker.ingest([sub('c'), sub('b'), sub('a')])).toEqual([sub('b'), sub('c')]);
  });

  it('does not alert twice for the same subscriber', () => {
    const tracker = createSubscriberTracker();
    tracker.ingest([sub('a')]);
    expect(tracker.ingest([sub('b'), sub('a')])).toEqual([sub('b')]);
    expect(tracker.ingest([sub('b'), sub('a')])).toEqual([]);
  });

  it('baselines an empty first poll, so the next subscriber alerts', () => {
    const tracker = createSubscriberTracker();
    expect(tracker.ingest([])).toEqual([]);
    expect(tracker.ingest([sub('a')])).toEqual([sub('a')]);
  });

  it('caps a burst of new subscribers', () => {
    const tracker = createSubscriberTracker(3);
    tracker.ingest([]);
    const burst = ['e', 'd', 'c', 'b', 'a'].map((id) => sub(id));
    // Keeps the newest three, still oldest first.
    expect(tracker.ingest(burst).map((s) => s.id)).toEqual(['c', 'd', 'e']);
  });

  it('forgets everything on reset, so a new connection baselines again', () => {
    const tracker = createSubscriberTracker();
    tracker.ingest([sub('a')]);
    tracker.reset();
    expect(tracker.baselined).toBe(false);
    expect(tracker.ingest([sub('a'), sub('b')])).toEqual([]);
  });
});

describe('backoffDelay', () => {
  it('doubles from the poll interval and is capped', () => {
    expect(backoffDelay(0)).toBe(POLL_MS);
    expect(backoffDelay(1)).toBe(POLL_MS * 2);
    expect(backoffDelay(2)).toBe(POLL_MS * 4);
    expect(backoffDelay(50)).toBe(15 * 60_000);
  });

  it('waits at least 30 minutes after the quota is used up', () => {
    expect(backoffDelay(0, 'quota')).toBeGreaterThanOrEqual(30 * 60_000);
  });
});

describe('startSubscriberPoller', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function setup(fetchSubscribers: (token: string) => Promise<Subscriber[]>) {
    const onAlert = vi.fn();
    const onStatus = vi.fn();
    const onAuthLost = vi.fn();
    const stop = startSubscriberPoller({
      token: 'tok',
      fetchSubscribers: (token) => fetchSubscribers(token),
      onAlert,
      onStatus,
      onAuthLost,
    });
    return { onAlert, onStatus, onAuthLost, stop };
  }

  it('baselines silently, then alerts for a new subscriber on a later poll', async () => {
    const lists = [[sub('a')], [sub('b'), sub('a')]];
    const { onAlert, stop } = setup(async () => lists.shift() ?? []);
    await vi.advanceTimersByTimeAsync(0);
    expect(onAlert).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(POLL_MS);
    expect(onAlert).toHaveBeenCalledTimes(1);
    expect(onAlert).toHaveBeenCalledWith(sub('b'));
    stop();
  });

  it('reports a successful check with the time and keeps polling', async () => {
    const { onStatus, stop } = setup(async () => []);
    await vi.advanceTimersByTimeAsync(0);
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'watching', error: '' }));
    stop();
  });

  it('backs off after failures, then recovers and does not alert for the gap twice', async () => {
    const calls: number[] = [];
    let n = 0;
    const { onAlert, onStatus, stop } = setup(async () => {
      calls.push(Date.now());
      n += 1;
      if (n === 1) return [sub('a')];
      if (n <= 3) throw new SubscriberApiError('transient', 'down');
      return [sub('b'), sub('a')];
    });
    await vi.advanceTimersByTimeAsync(0); // baseline
    await vi.advanceTimersByTimeAsync(POLL_MS); // failure 1
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ state: 'retrying' }));
    await vi.advanceTimersByTimeAsync(POLL_MS * 2); // failure 2 after doubled delay
    await vi.advanceTimersByTimeAsync(POLL_MS * 4); // success
    expect(calls).toHaveLength(4);
    expect(onAlert).toHaveBeenCalledTimes(1);
    expect(onAlert).toHaveBeenCalledWith(sub('b'));
    stop();
  });

  it('stops and reports lost access on an auth error', async () => {
    const { onAuthLost, stop } = setup(async () => {
      throw new SubscriberApiError('auth', 'expired');
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(onAuthLost).toHaveBeenCalledTimes(1);
    const fetchCount = vi.getTimerCount();
    expect(fetchCount).toBe(0);
    stop();
  });

  it('waits a long time after quota is used up', async () => {
    const fetchSubscribers = vi.fn(async () => {
      throw new SubscriberApiError('quota', 'quota');
    });
    const { stop } = setup(fetchSubscribers);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(29 * 60_000);
    expect(fetchSubscribers).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(fetchSubscribers).toHaveBeenCalledTimes(2);
    stop();
  });

  it('does not poll again after stop', async () => {
    const fetchSubscribers = vi.fn(async () => []);
    const { stop } = setup(fetchSubscribers);
    await vi.advanceTimersByTimeAsync(0);
    stop();
    await vi.advanceTimersByTimeAsync(POLL_MS * 10);
    expect(fetchSubscribers).toHaveBeenCalledTimes(1);
  });

  it('passes the token only to the fetcher, never to callbacks', async () => {
    const { onAlert, onStatus, stop } = setup(async () => {
      throw new SubscriberApiError('transient', 'down');
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(JSON.stringify([onAlert.mock.calls, onStatus.mock.calls])).not.toContain('tok"');
    stop();
  });
});

describe('review fixes', () => {
  it('does not alert for an older subscriber that slides into the 50-item window', () => {
    const tracker = createSubscriberTracker();
    tracker.ingest([sub('a'), sub('b'), sub('c')]);
    // b unsubscribed or went private, so older subscriber d now fits in the window.
    expect(tracker.ingest([sub('a'), sub('c'), sub('d')])).toEqual([]);
    // d is remembered, so it never alerts later either.
    expect(tracker.ingest([sub('a'), sub('c'), sub('d')])).toEqual([]);
  });

  it('still alerts for a new subscriber at the top while an older one slides in', () => {
    const tracker = createSubscriberTracker();
    tracker.ingest([sub('a'), sub('b'), sub('c')]);
    expect(tracker.ingest([sub('n'), sub('a'), sub('c'), sub('d')])).toEqual([sub('n')]);
  });

  it('alerts when the previous newest subscriber left at the same time as a new one arrived', () => {
    const tracker = createSubscriberTracker();
    tracker.ingest([sub('a'), sub('b')]);
    expect(tracker.ingest([sub('n'), sub('b')])).toEqual([sub('n')]);
  });

  it('treats a request timeout (408) as temporary, not as lost access', async () => {
    const fetchImpl = vi.fn(async () => response({}, 408));
    await expect(fetchRecentSubscribers('t', new AbortController().signal, fetchImpl)).rejects.toMatchObject({
      kind: 'transient',
    });
  });

  it('baselines silently after a failed first check, so the gap never floods alerts', async () => {
    vi.useFakeTimers();
    try {
      let n = 0;
      const onAlert = vi.fn();
      const stop = startSubscriberPoller({
        token: 't',
        fetchSubscribers: async () => {
          n += 1;
          if (n === 1) throw new SubscriberApiError('transient', 'down');
          return [sub('a'), sub('b')];
        },
        onAlert,
        onStatus: vi.fn(),
        onAuthLost: vi.fn(),
      });
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(POLL_MS * 2);
      expect(n).toBe(2);
      expect(onAlert).not.toHaveBeenCalled();
      stop();
    } finally {
      vi.useRealTimers();
    }
  });
});
