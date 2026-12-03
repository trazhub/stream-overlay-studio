import { RELAY_URL } from '../config/relay';
import { TWITCH_CLIENT_ID } from '../config/twitch';

type State = 'checking' | 'ok' | 'warn' | 'down' | 'idle';

interface ServiceInfo {
  id: string;
  name: string;
  role: string;
  endpoint: string;
  state: State;
  label: string;
  detail: string;
  latencyMs?: number;
  optional?: boolean;
}

interface HealthPayload {
  status?: unknown;
  services?: {
    youtube?: { configured?: boolean };
    kick?: { configured?: boolean };
  };
}

const TIMEOUT_MS = 8000;

const services: ServiceInfo[] = [
  {
    id: 'relay',
    name: 'Overlay Relay',
    role: 'Cloudflare Worker proxy for public counts',
    endpoint: RELAY_URL || 'Not configured',
    state: 'checking',
    label: 'Checking…',
    detail: 'Connecting to relay health endpoint…',
  },
  {
    id: 'youtube',
    name: 'YouTube Data API v3',
    role: 'Automatic YouTube subscriber goals (via relay)',
    endpoint: 'googleapis.com/youtube/v3',
    state: 'checking',
    label: 'Checking…',
    detail: 'Testing cached channel lookup…',
  },
  {
    id: 'kick',
    name: 'Kick Public API',
    role: 'Automatic Kick subscriber goals (via relay)',
    endpoint: 'api.kick.com/public/v1',
    state: 'checking',
    label: 'Checking…',
    detail: 'Checking relay configuration…',
    optional: true,
  },
  {
    id: 'twitch',
    name: 'Twitch OAuth & API',
    role: 'Browser-direct Twitch follower & subscriber goals',
    endpoint: 'id.twitch.tv / api.twitch.tv',
    state: 'checking',
    label: 'Checking…',
    detail: 'Probing Twitch OAuth discovery…',
  },
  {
    id: 'fonts',
    name: 'Google Fonts',
    role: 'Custom typography for OBS widgets',
    endpoint: 'fonts.googleapis.com',
    state: 'checking',
    label: 'Checking…',
    detail: 'Checking font stylesheet delivery…',
  },
  {
    id: 'obs',
    name: 'OBS WebSocket (Local)',
    role: 'Live goal updates on your own computer',
    endpoint: 'ws://127.0.0.1:4455',
    state: 'idle',
    label: 'Local check',
    detail: 'Runs only on your PC when OBS WebSocket Server is enabled. Click below to test.',
    optional: true,
  },
];

const listEl = document.getElementById('service-list')!;
const bannerEl = document.getElementById('overall-banner')!;
const overallDotEl = document.getElementById('overall-dot')!;
const overallTitleEl = document.getElementById('overall-title')!;
const overallSubEl = document.getElementById('overall-sub')!;
const refreshBtn = document.getElementById('refresh-btn') as HTMLButtonElement;

function updateOverall(checkedAt?: Date): void {
  const active = services.filter((s) => s.id !== 'obs');
  const checking = active.some((s) => s.state === 'checking');
  const anyDown = active.some((s) => s.state === 'down');
  const anyWarn = active.some((s) => s.state === 'warn' && !s.optional);
  const unconfiguredOptional = active.filter((s) => s.optional && s.state === 'idle');

  let state: State = 'ok';
  let title = 'All configured systems operational';
  if (checking) {
    state = 'checking';
    title = 'Checking services…';
  } else if (anyDown) {
    state = 'down';
    title = 'Some services are experiencing issues';
  } else if (anyWarn) {
    state = 'warn';
    title = 'Partial service degradation';
  }

  bannerEl.dataset.state = state;
  overallDotEl.dataset.state = state;
  overallTitleEl.textContent = title;

  if (checking) {
    overallSubEl.textContent = 'Running live probes from your browser.';
  } else {
    const time = (checkedAt ?? new Date()).toLocaleTimeString();
    const note =
      unconfiguredOptional.length > 0
        ? ` · Optional not enabled: ${unconfiguredOptional.map((s) => s.name).join(', ')}`
        : '';
    overallSubEl.textContent = `Last checked at ${time}${note}`;
  }
}

function render(): void {
  listEl.replaceChildren(
    ...services.map((svc) => {
      const card = document.createElement('article');
      card.className = 'cell flex flex-col justify-between gap-3';

      const top = document.createElement('div');
      top.className = 'flex items-start justify-between gap-3';

      const left = document.createElement('div');
      const h3 = document.createElement('h3');
      h3.className = 'text-base font-semibold text-neutral-100';
      h3.textContent = svc.name;
      const role = document.createElement('p');
      role.className = 'mt-0.5 text-xs text-neutral-400';
      role.textContent = svc.role;
      left.append(h3, role);

      const badge = document.createElement('span');
      badge.className = 'status-badge';
      badge.dataset.state = svc.state;
      const dot = document.createElement('span');
      dot.className = 'status-dot';
      dot.dataset.state = svc.state;
      dot.setAttribute('aria-hidden', 'true');
      const labelText = document.createElement('span');
      labelText.textContent = svc.label;
      badge.append(dot, labelText);

      top.append(left, badge);

      const detail = document.createElement('p');
      detail.className = 'text-sm text-neutral-300';
      detail.textContent = svc.detail;

      const meta = document.createElement('div');
      meta.className = 'flex flex-wrap items-center justify-between gap-2 border-t border-neutral-800/80 pt-2.5 text-xs text-neutral-500';
      const ep = document.createElement('span');
      ep.className = 'truncate font-mono';
      ep.textContent = svc.endpoint;
      meta.append(ep);

      if (svc.id === 'obs') {
        const testBtn = document.createElement('button');
        testBtn.type = 'button';
        testBtn.className = 'button button-ghost px-2.5! py-1! text-xs!';
        testBtn.textContent = svc.state === 'checking' ? 'Testing…' : 'Test local OBS';
        testBtn.disabled = svc.state === 'checking';
        testBtn.addEventListener('click', () => void testLocalObs());
        meta.append(testBtn);
      } else if (svc.latencyMs !== undefined) {
        const ms = document.createElement('span');
        ms.className = 'font-mono text-neutral-400';
        ms.textContent = `${svc.latencyMs} ms`;
        meta.append(ms);
      }

      card.append(top, detail, meta);
      return card;
    }),
  );
}

function setService(id: string, patch: Partial<ServiceInfo>): void {
  const svc = services.find((s) => s.id === id);
  if (!svc) return;
  Object.assign(svc, patch);
  render();
}

async function timedFetch(url: string): Promise<{ response: Response; ms: number }> {
  const start = performance.now();
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), cache: 'no-store' });
  return { response, ms: Math.round(performance.now() - start) };
}

async function checkRelayAndPlatforms(): Promise<void> {
  if (!RELAY_URL) {
    setService('relay', { state: 'idle', label: 'Not configured', detail: 'No relay URL is set in this build.' });
    setService('youtube', { state: 'idle', label: 'Not configured', detail: 'Requires a deployed relay.' });
    setService('kick', { state: 'idle', label: 'Not configured', detail: 'Requires a deployed relay.' });
    return;
  }

  let health: HealthPayload | null = null;
  try {
    const healthUrl = new URL('/health', RELAY_URL).href;
    const { response, ms } = await timedFetch(healthUrl);
    if (response.ok) {
      health = (await response.json()) as HealthPayload;
      if (health.status === 'ok') {
        setService('relay', {
          state: 'ok',
          label: 'Operational',
          detail: 'Cloudflare Worker relay is online and accepting requests.',
          latencyMs: ms,
        });
      } else {
        setService('relay', {
          state: 'warn',
          label: 'Unexpected',
          detail: 'Relay responded but did not return healthy status.',
          latencyMs: ms,
        });
      }
    } else if (response.status === 400) {
      // Older worker version without /health responds 400 "Enter a handle".
      setService('relay', {
        state: 'ok',
        label: 'Operational',
        detail: 'Relay is reachable (older worker build without /health route).',
        latencyMs: ms,
      });
    } else if (response.status === 429) {
      setService('relay', {
        state: 'warn',
        label: 'Rate limited',
        detail: 'Too many status checks from your IP. Try again in a minute.',
        latencyMs: ms,
      });
    } else {
      setService('relay', {
        state: 'down',
        label: `HTTP ${response.status}`,
        detail: 'Relay returned an error status.',
        latencyMs: ms,
      });
    }
  } catch {
    setService('relay', {
      state: 'down',
      label: 'Unreachable',
      detail: 'Could not connect to the Cloudflare Worker relay.',
      latencyMs: undefined,
    });
    setService('youtube', { state: 'down', label: 'Unavailable', detail: 'Relay is unreachable.', latencyMs: undefined });
    setService('kick', { state: 'down', label: 'Unavailable', detail: 'Relay is unreachable.', latencyMs: undefined });
    return;
  }

  // Probe YouTube via relay (4-minute cache keeps quota cost negligible).
  const ytConfigured = health?.services?.youtube?.configured;
  if (ytConfigured === false) {
    setService('youtube', {
      state: 'warn',
      label: 'Not configured',
      detail: 'YOUTUBE_API_KEY secret is not set on the relay.',
      latencyMs: undefined,
    });
  } else {
    try {
      const ytUrl = new URL(RELAY_URL);
      ytUrl.searchParams.set('platform', 'youtube');
      ytUrl.searchParams.set('channel', '@YouTube');
      const { response, ms } = await timedFetch(ytUrl.href);
      const body = (await response.json().catch(() => ({}))) as { count?: unknown; error?: unknown };
      if (response.ok && typeof body.count === 'number') {
        setService('youtube', {
          state: 'ok',
          label: 'Operational',
          detail: 'Live subscriber lookup succeeded via YouTube Data API v3.',
          latencyMs: ms,
        });
      } else if (response.status === 503) {
        setService('youtube', {
          state: 'warn',
          label: 'Not configured',
          detail: typeof body.error === 'string' ? body.error : 'YouTube counting is not switched on yet.',
          latencyMs: ms,
        });
      } else if (response.status === 429 || (typeof body.error === 'string' && /quota/i.test(body.error))) {
        setService('youtube', {
          state: 'warn',
          label: 'Quota / Limit',
          detail: typeof body.error === 'string' ? body.error : 'Rate limited or daily YouTube quota reached.',
          latencyMs: ms,
        });
      } else {
        setService('youtube', {
          state: 'down',
          label: 'Degraded',
          detail: typeof body.error === 'string' ? body.error : `Relay answered HTTP ${response.status}.`,
          latencyMs: ms,
        });
      }
    } catch {
      setService('youtube', {
        state: 'down',
        label: 'Unreachable',
        detail: 'Could not complete the YouTube check through the relay.',
        latencyMs: undefined,
      });
    }
  }

  // Probe Kick via relay (or report cleanly when optional Kick secrets are not set).
  const kickConfigured = health?.services?.kick?.configured;
  if (kickConfigured === false) {
    setService('kick', {
      state: 'idle',
      label: 'Not configured',
      detail: 'Optional Kick developer credentials are not installed on the relay yet.',
      latencyMs: undefined,
    });
  } else {
    try {
      const kickUrl = new URL(RELAY_URL);
      kickUrl.searchParams.set('platform', 'kick');
      kickUrl.searchParams.set('channel', 'kick');
      const { response, ms } = await timedFetch(kickUrl.href);
      const body = (await response.json().catch(() => ({}))) as { count?: unknown; error?: unknown };
      if (response.ok && typeof body.count === 'number') {
        setService('kick', {
          state: 'ok',
          label: 'Operational',
          detail: 'Live subscriber lookup succeeded via Kick Public API.',
          latencyMs: ms,
        });
      } else if (response.status === 503) {
        setService('kick', {
          state: 'idle',
          label: 'Not configured',
          detail: 'Optional Kick developer credentials are not installed on the relay yet.',
          latencyMs: ms,
        });
      } else if (typeof body.error === 'string' && /no kick channel/i.test(body.error)) {
        setService('kick', {
          state: 'ok',
          label: 'Operational',
          detail: 'Kick OAuth and Public API responded normally.',
          latencyMs: ms,
        });
      } else {
        setService('kick', {
          state: 'down',
          label: 'Degraded',
          detail: typeof body.error === 'string' ? body.error : `Relay answered HTTP ${response.status}.`,
          latencyMs: ms,
        });
      }
    } catch {
      setService('kick', {
        state: 'down',
        label: 'Unreachable',
        detail: 'Could not complete the Kick check through the relay.',
        latencyMs: undefined,
      });
    }
  }
}

async function checkTwitch(): Promise<void> {
  if (!TWITCH_CLIENT_ID) {
    setService('twitch', {
      state: 'idle',
      label: 'Not configured',
      detail: 'No Twitch Client ID is configured in this build.',
      latencyMs: undefined,
    });
    return;
  }
  try {
    const { response, ms } = await timedFetch('https://id.twitch.tv/oauth2/.well-known/openid-configuration');
    if (response.ok) {
      setService('twitch', {
        state: 'ok',
        label: 'Operational',
        detail: 'Twitch OAuth & API endpoints are reachable from your browser.',
        latencyMs: ms,
      });
    } else {
      setService('twitch', {
        state: 'down',
        label: `HTTP ${response.status}`,
        detail: 'Twitch OAuth discovery returned an unexpected status.',
        latencyMs: ms,
      });
    }
  } catch {
    setService('twitch', {
      state: 'down',
      label: 'Unreachable',
      detail: 'Could not reach id.twitch.tv from your browser.',
      latencyMs: undefined,
    });
  }
}

async function checkGoogleFonts(): Promise<void> {
  try {
    const { response, ms } = await timedFetch('https://fonts.googleapis.com/css2?family=Inter:wght@600&display=swap');
    if (response.ok) {
      setService('fonts', {
        state: 'ok',
        label: 'Operational',
        detail: 'Google Fonts CSS and webfont CDN are reachable.',
        latencyMs: ms,
      });
    } else {
      setService('fonts', {
        state: 'warn',
        label: `HTTP ${response.status}`,
        detail: 'Google Fonts responded with an error; widgets fall back to system fonts.',
        latencyMs: ms,
      });
    }
  } catch {
    setService('fonts', {
      state: 'warn',
      label: 'Unreachable',
      detail: 'Could not reach Google Fonts; widgets fall back to system fonts.',
      latencyMs: undefined,
    });
  }
}

async function testLocalObs(): Promise<void> {
  setService('obs', { state: 'checking', label: 'Testing…', detail: 'Connecting to ws://127.0.0.1:4455…' });
  const start = performance.now();
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = (patch: Partial<ServiceInfo>) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      setService('obs', patch);
      resolve();
    };
    let socket: WebSocket;
    try {
      socket = new WebSocket('ws://127.0.0.1:4455');
    } catch {
      finish({
        state: 'warn',
        label: 'Blocked',
        detail: 'Your browser blocked local WebSocket access to 127.0.0.1:4455.',
      });
      return;
    }
    const timer = window.setTimeout(() => {
      socket.close();
      finish({
        state: 'idle',
        label: 'Not detected',
        detail: 'No response on port 4455. Make sure OBS is open and WebSocket Server is enabled.',
      });
    }, 3000);
    socket.onmessage = () => {
      const ms = Math.round(performance.now() - start);
      socket.close();
      finish({
        state: 'ok',
        label: `Reachable (${ms} ms)`,
        detail: 'OBS WebSocket Server answered on port 4455. Ready for live goal updates.',
      });
    };
    socket.onerror = () => {
      finish({
        state: 'idle',
        label: 'Not running',
        detail: 'OBS WebSocket Server was not found on 127.0.0.1:4455 on this computer.',
      });
    };
    socket.onclose = () => {
      finish({
        state: 'idle',
        label: 'Not running',
        detail: 'OBS WebSocket Server was not found on 127.0.0.1:4455 on this computer.',
      });
    };
  });
}

async function runAllChecks(): Promise<void> {
  refreshBtn.disabled = true;
  for (const svc of services) {
    if (svc.id === 'obs') continue;
    svc.state = 'checking';
    svc.label = 'Checking…';
    svc.latencyMs = undefined;
  }
  render();
  updateOverall();

  await Promise.all([checkRelayAndPlatforms(), checkTwitch(), checkGoogleFonts()]);

  updateOverall(new Date());
  refreshBtn.disabled = false;
}

refreshBtn.addEventListener('click', () => void runAllChecks());
void runAllChecks();
