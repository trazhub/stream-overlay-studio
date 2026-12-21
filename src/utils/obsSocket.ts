/** Minimal client for the WebSocket server built into OBS (obs-websocket protocol 5). */

async function sha256Base64(text: string): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto is unavailable in this browser context. Open the Studio over HTTPS or localhost.');
  }
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}

export async function obsAuth(password: string, salt: string, challenge: string): Promise<string> {
  return sha256Base64((await sha256Base64(password + salt)) + challenge);
}

/** OBS refused a request, or never answered it. The message is safe to show to the user. */
export class ObsRequestError extends Error {}

export interface ObsConnection {
  /** Raises a window event in every OBS Browser Source. Returns false if it could not be handed to OBS. */
  emit: (eventName: string, eventData: Record<string, string>) => boolean;
  /** Sends an obs-websocket request and resolves with OBS's answer. Rejects with an ObsRequestError. */
  request: (requestType: string, requestData?: object) => Promise<Record<string, unknown>>;
  close: () => void;
}

interface Handlers {
  onReady: () => void;
  /** retry is false when trying again cannot help, such as after a wrong password. */
  onError: (message: string, retry: boolean) => void;
}

const AUTH_FAILED = 4009;
/** How long a request may wait for OBS before it is given up on. */
const REQUEST_TIMEOUT_MS = 10_000;

interface PendingRequest {
  resolve: (data: Record<string, unknown>) => void;
  reject: (error: ObsRequestError) => void;
  timer: ReturnType<typeof setTimeout>;
}

export function connectObs(password: string, { onReady, onError }: Handlers): ObsConnection {
  let socket: WebSocket;
  try {
    socket = new WebSocket('ws://127.0.0.1:4455');
  } catch {
    onError(
      'Your browser blocked the local connection to OBS. Allow local network access for this site and try again.',
      false,
    );
    return {
      emit: () => false,
      request: () => Promise.reject(new ObsRequestError('OBS is not connected.')),
      close() {},
    };
  }

  let ready = false;
  let closed = false;
  let requests = 0;
  const pending = new Map<string, PendingRequest>();
  const failPending = (message: string) => {
    for (const [id, request] of pending) {
      clearTimeout(request.timer);
      request.reject(new ObsRequestError(message));
      pending.delete(id);
    }
  };
  const send = (op: number, d: object): boolean => {
    if (closed || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify({ op, d }));
      return true;
    } catch {
      // Closing or interrupted socket: onclose handles reporting/retrying.
      return false;
    }
  };

  socket.onmessage = async (event) => {
    let payload: { op?: unknown; d?: Record<string, unknown> };
    try {
      payload = JSON.parse(String(event.data)) as { op?: unknown; d?: Record<string, unknown> };
    } catch {
      return;
    }
    const { op, d } = payload;
    if (op === 0 && d) {
      const auth = d.authentication as { salt?: unknown; challenge?: unknown } | undefined;
      let authentication: string | undefined;
      if (auth && typeof auth.salt === 'string' && typeof auth.challenge === 'string') {
        try {
          authentication = await obsAuth(password, auth.salt, auth.challenge);
        } catch (error) {
          closed = true;
          socket.close();
          onError(error instanceof Error ? error.message : 'Could not authenticate with OBS.', false);
          return;
        }
      }
      send(1, { rpcVersion: 1, authentication, eventSubscriptions: 0 });
    } else if (op === 2) {
      ready = true;
      onReady();
    } else if (op === 7 && d) {
      const status = d.requestStatus as { result?: unknown; comment?: unknown; code?: unknown } | undefined;
      const waiting = typeof d.requestId === 'string' ? pending.get(d.requestId) : undefined;
      if (waiting && typeof d.requestId === 'string') {
        // An answer to a request someone is waiting on: hand it over, and do not treat a refusal as a lost connection.
        pending.delete(d.requestId);
        clearTimeout(waiting.timer);
        if (status && status.result === false) {
          waiting.reject(new ObsRequestError(String(status.comment || `OBS refused the request (code ${String(status.code)}).`)));
        } else {
          waiting.resolve((d.responseData as Record<string, unknown> | undefined) ?? {});
        }
      } else if (status && status.result === false) {
        onError(`OBS rejected the update: ${String(status.comment ?? status.code ?? 'unknown error')}`, false);
      }
    }
  };

  socket.onclose = (event) => {
    ready = false;
    failPending('The connection to OBS was lost.');
    if (closed) return;
    onError(
      event.code === AUTH_FAILED
        ? 'Wrong password.'
        : 'No connection to OBS. Check that OBS is open and its WebSocket server is enabled on port 4455.',
      event.code !== AUTH_FAILED,
    );
  };

  return {
    emit(eventName, eventData) {
      if (!ready || socket.readyState !== WebSocket.OPEN) return false;
      return send(6, {
        requestType: 'CallVendorRequest',
        requestId: String(++requests),
        requestData: {
          vendorName: 'obs-browser',
          requestType: 'emit_event',
          requestData: { event_name: eventName, event_data: eventData },
        },
      });
    },
    request(requestType, requestData) {
      if (!ready || socket.readyState !== WebSocket.OPEN) {
        return Promise.reject(new ObsRequestError('OBS is not connected.'));
      }
      return new Promise((resolve, reject) => {
        const requestId = String(++requests);
        const timer = setTimeout(() => {
          pending.delete(requestId);
          reject(new ObsRequestError('OBS did not answer in time.'));
        }, REQUEST_TIMEOUT_MS);
        pending.set(requestId, { resolve, reject, timer });
        if (!send(6, { requestType, requestId, ...(requestData ? { requestData } : {}) })) {
          pending.delete(requestId);
          clearTimeout(timer);
          reject(new ObsRequestError('OBS is not connected.'));
        }
      });
    },
    close() {
      closed = true;
      ready = false;
      failPending('The connection to OBS was closed.');
      socket.close();
    },
  };
}
