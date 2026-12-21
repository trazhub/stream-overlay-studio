import { afterEach, describe, expect, it, vi } from 'vitest';
import { connectObs } from './obsSocket';

afterEach(() => vi.unstubAllGlobals());

describe('connectObs', () => {
  it('reports an error instead of throwing when the browser blocks WebSocket creation', () => {
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor() {
          throw new DOMException('Blocked mixed content', 'SecurityError');
        }
      },
    );
    const onError = vi.fn();
    const conn = connectObs('secret', { onReady: vi.fn(), onError });
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('blocked'), false);
    expect(() => conn.emit('e', {})).not.toThrow();
    expect(() => conn.close()).not.toThrow();
  });

  it('reports whether an event was actually sent to OBS', () => {
    const sent: string[] = [];
    let instance!: { onmessage: (e: { data: unknown }) => Promise<void> };
    vi.stubGlobal(
      'WebSocket',
      class {
        static OPEN = 1;
        readyState = 1;
        close = vi.fn();
        send = (text: string) => sent.push(text);
        onmessage: unknown;
        constructor() {
          instance = this as never;
        }
      },
    );
    const conn = connectObs('', { onReady: vi.fn(), onError: vi.fn() });
    expect(conn.emit('e', { a: 'b' })).toBe(false); // not identified yet
    void instance.onmessage({ data: JSON.stringify({ op: 2, d: {} }) });
    expect(conn.emit('e', { a: 'b' })).toBe(true);
    expect(sent).toHaveLength(1);
    conn.close();
    expect(conn.emit('e', {})).toBe(false);
  });

  it('ignores malformed JSON frames without crashing', async () => {
    let instance: { onmessage?: (e: { data: unknown }) => Promise<void>; close: () => void } | null = null;
    vi.stubGlobal(
      'WebSocket',
      class {
        readyState = 1;
        close = vi.fn();
        send = vi.fn();
        constructor() {
          instance = this;
        }
      },
    );
    const onError = vi.fn();
    connectObs('', { onReady: vi.fn(), onError });
    await expect(instance!.onmessage?.({ data: '{not-json' })).resolves.toBeUndefined();
    expect(onError).not.toHaveBeenCalled();
  });
});

describe('connectObs requests', () => {
  class FakeSocket {
    static OPEN = 1;
    readyState = 1;
    sent: { op: number; d: Record<string, unknown> }[] = [];
    onmessage?: (e: { data: unknown }) => Promise<void>;
    onclose?: (e: { code: number }) => void;
    send = (text: string) => void this.sent.push(JSON.parse(text));
    close = vi.fn();
    receive(op: number, d: unknown) {
      return this.onmessage!({ data: JSON.stringify({ op, d }) });
    }
  }

  async function ready() {
    let socket!: FakeSocket;
    vi.stubGlobal(
      'WebSocket',
      class extends FakeSocket {
        constructor() {
          super();
          socket = this;
        }
      },
    );
    const handlers = { onReady: vi.fn(), onError: vi.fn() };
    const conn = connectObs('', handlers);
    await socket.receive(2, {});
    return { conn, socket, handlers };
  }

  const reply = (socket: FakeSocket, index: number, result: boolean, responseData?: object, code = 100, comment = '') =>
    socket.receive(7, {
      requestId: socket.sent[index]!.d.requestId,
      requestStatus: { result, code, comment },
      responseData,
    });

  it('sends the request and resolves with the response data', async () => {
    const { conn, socket } = await ready();
    const pending = conn.request('GetCurrentProgramScene');
    expect(socket.sent[0]).toMatchObject({ op: 6, d: { requestType: 'GetCurrentProgramScene' } });
    await reply(socket, 0, true, { currentProgramSceneName: 'Main' });
    await expect(pending).resolves.toEqual({ currentProgramSceneName: 'Main' });
  });

  it('passes request data through', async () => {
    const { conn, socket } = await ready();
    void conn.request('CreateInput', { inputName: 'A' });
    expect(socket.sent[0]!.d.requestData).toEqual({ inputName: 'A' });
  });

  it('resolves with an empty object when OBS sends no data', async () => {
    const { conn, socket } = await ready();
    const pending = conn.request('SetInputSettings');
    await reply(socket, 0, true);
    await expect(pending).resolves.toEqual({});
  });

  it('rejects with the reason OBS gives, and does not report it as a lost connection', async () => {
    const { conn, socket, handlers } = await ready();
    const pending = conn.request('CreateInput');
    await reply(socket, 0, false, undefined, 601, 'A source already exists by that name.');
    await expect(pending).rejects.toThrow('A source already exists by that name.');
    expect(handlers.onError).not.toHaveBeenCalled();
  });

  it('matches answers to the right request when several are waiting', async () => {
    const { conn, socket } = await ready();
    const first = conn.request('A');
    const second = conn.request('B');
    await reply(socket, 1, true, { which: 'second' });
    await reply(socket, 0, true, { which: 'first' });
    await expect(first).resolves.toEqual({ which: 'first' });
    await expect(second).resolves.toEqual({ which: 'second' });
  });

  it('rejects at once when OBS is not connected', async () => {
    let socket!: FakeSocket;
    vi.stubGlobal(
      'WebSocket',
      class extends FakeSocket {
        constructor() {
          super();
          socket = this;
        }
      },
    );
    const conn = connectObs('', { onReady: vi.fn(), onError: vi.fn() });
    await expect(conn.request('GetVersion')).rejects.toThrow(/not connected/i);
    expect(socket.sent).toHaveLength(0);
  });

  it('rejects waiting requests when the connection drops', async () => {
    const { conn, socket } = await ready();
    const pending = conn.request('GetInputList');
    socket.onclose?.({ code: 1006 });
    await expect(pending).rejects.toThrow(/connection/i);
  });

  it('gives up on a request OBS never answers', async () => {
    vi.useFakeTimers();
    try {
      const { conn } = await ready();
      const pending = conn.request('GetInputList');
      const assertion = expect(pending).rejects.toThrow(/did not answer/i);
      await vi.advanceTimersByTimeAsync(15_000);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });

  it('still reports a refused event as an error, as before', async () => {
    const { conn, socket, handlers } = await ready();
    conn.emit('overlay-studio:alert', { alert: '{}' });
    await reply(socket, 0, false, undefined, 600, 'no browser source support');
    expect(handlers.onError).toHaveBeenCalledWith(expect.stringContaining('no browser source support'), false);
  });

  it('ignores answers for requests it no longer waits for', async () => {
    const { socket } = await ready();
    await expect(socket.receive(7, { requestId: '999', requestStatus: { result: true } })).resolves.toBeUndefined();
  });
});
