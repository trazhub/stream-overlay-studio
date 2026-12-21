/**
 * The page the desktop app opens in the browser (desktop-signin.html) hands the Google token back to the app
 * on this same computer. These helpers check the link it was opened with and shape what it sends back.
 */
import type { GoogleSignInResult } from './desktop';

export interface HandoffParams {
  /** The port the desktop app is listening on, on 127.0.0.1. */
  port: number;
  /** A one-time code the app made up. It is not from Google. Without it the app accepts nothing. */
  code: string;
}

/** Reads the link's parameters, and returns nothing at all unless every one is exactly right. */
export function parseHandoffParams(search: string): HandoffParams | null {
  const params = new URLSearchParams(search);
  const ports = params.getAll('port');
  const codes = params.getAll('code');
  if (ports.length !== 1 || codes.length !== 1) return null;
  const [rawPort] = ports;
  const [code] = codes;
  if (!/^\d{4,5}$/.test(rawPort!)) return null;
  const port = Number(rawPort);
  if (port < 1024 || port > 65535) return null;
  if (!/^[0-9a-f]{64}$/.test(code!)) return null;
  return { port, code: code! };
}

/** The form fields the app expects. The lifetime is in whole seconds, and never zero. */
export function handoffFields(code: string, result: GoogleSignInResult): Record<string, string> {
  return {
    code,
    access_token: result.token,
    expires_in: String(Math.max(1, Math.floor(result.expiresInMs / 1000))),
    scope: result.scope,
  };
}
