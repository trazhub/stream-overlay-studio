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

export interface ObsConnection {
  /** Raises a window event in every OBS Browser Source. */
  /** Returns false when the event could not be handed to OBS, for example while disconnected. */
  emit: (eventName: string, eventData: Record<string, string>) => boolean;
  close: () => void;
}

interface Handlers {
  onReady: () => void;
  /** retry is false when trying again cannot help, such as after a wrong password. */
  onError: (message: string, retry: boolean) => void;
}

const AUTH_FAILED = 4009;

export function connectObs(password: string, { onReady, onError }: Handlers): ObsConnection {
  let socket: WebSocket;
  try {
    socket = new WebSocket('ws://127.0.0.1:4455');
  } catch {
    onError(
      'Your browser blocked the local connection to OBS. Allow local network access for this site and try again.',
      false,
    );
    return { emit: () => false, close() {} };
  }

  let ready = false;
  let closed = false;
  let requests = 0;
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
      if (status && status.result === false) {
        onError(`OBS rejected the update: ${String(status.comment ?? status.code ?? 'unknown error')}`, false);
      }
    }
  };

  socket.onclose = (event) => {
    ready = false;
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
    close() {
      closed = true;
      ready = false;
      socket.close();
    },
  };
}
