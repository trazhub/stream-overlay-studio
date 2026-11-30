/** Minimal client for the WebSocket server built into OBS (obs-websocket protocol 5). */

async function sha256Base64(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
}

export async function obsAuth(password: string, salt: string, challenge: string): Promise<string> {
  return sha256Base64((await sha256Base64(password + salt)) + challenge);
}

export interface ObsConnection {
  /** Raises a window event in every OBS Browser Source. */
  emit: (eventName: string, eventData: Record<string, string>) => void;
  close: () => void;
}

interface Handlers {
  onReady: () => void;
  /** retry is false when trying again cannot help, such as after a wrong password. */
  onError: (message: string, retry: boolean) => void;
}

const AUTH_FAILED = 4009;

export function connectObs(password: string, { onReady, onError }: Handlers): ObsConnection {
  const socket = new WebSocket('ws://127.0.0.1:4455');
  let ready = false;
  let closed = false;
  let requests = 0;
  const send = (op: number, d: object) => socket.send(JSON.stringify({ op, d }));

  socket.onmessage = async (event) => {
    const { op, d } = JSON.parse(String(event.data));
    if (op === 0) {
      const authentication = d.authentication
        ? await obsAuth(password, d.authentication.salt, d.authentication.challenge)
        : undefined;
      if (!closed) send(1, { rpcVersion: 1, authentication, eventSubscriptions: 0 });
    } else if (op === 2) {
      ready = true;
      onReady();
    } else if (op === 7 && !d.requestStatus.result) {
      onError(`OBS rejected the update: ${d.requestStatus.comment ?? d.requestStatus.code}`, false);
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
      if (!ready || socket.readyState !== WebSocket.OPEN) return;
      send(6, {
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
      socket.close();
    },
  };
}
