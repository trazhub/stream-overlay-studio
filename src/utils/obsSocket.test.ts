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
