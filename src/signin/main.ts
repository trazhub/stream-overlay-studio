/**
 * The browser half of the desktop app's Google sign-in. The app opens this page with the port it is listening
 * on and a one-time code. The person signs in with Google here, and the token is posted back to the app on
 * 127.0.0.1. It is sent in a form body, never in a link, and it is not kept anywhere on this page.
 */
import { YOUTUBE_ALERTS_CLIENT_ID } from '../config/youtubeAlerts';
import { handoffFields, parseHandoffParams } from '../utils/desktopSignIn';
import { loadGoogleSignIn, requestToken } from '../utils/googleSignIn';

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ready = byId('ready');
const invalid = byId('invalid');
const button = byId<HTMLButtonElement>('sign-in');
const status = byId('status');

const params = parseHandoffParams(window.location.search);
// The one-time code has done its job once it is read, so take it out of the address bar and history entry.
window.history.replaceState(null, '', window.location.pathname);

if (!params || !YOUTUBE_ALERTS_CLIENT_ID) {
  invalid.hidden = false;
} else {
  const { port, code } = params;
  ready.hidden = false;
  button.addEventListener('click', () => {
    button.disabled = true;
    status.textContent = 'Waiting for Google…';
    loadGoogleSignIn()
      .then((oauth2) => requestToken(oauth2, YOUTUBE_ALERTS_CLIENT_ID))
      .then((result) => {
        status.textContent = 'Sending the sign-in back to the desktop app…';
        const form = document.createElement('form');
        form.method = 'post';
        form.action = `http://127.0.0.1:${port}/`;
        for (const [name, value] of Object.entries(handoffFields(code, result))) {
          const field = document.createElement('input');
          field.type = 'hidden';
          field.name = name;
          field.value = value;
          form.append(field);
        }
        document.body.append(form);
        form.submit();
      })
      .catch((error: unknown) => {
        status.textContent = error instanceof Error ? error.message : 'Sign-in did not finish. Try again.';
        button.disabled = false;
      });
  });
}
