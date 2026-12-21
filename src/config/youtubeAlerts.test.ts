import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DEFAULT_YOUTUBE_CLIENT_ID, YOUTUBE_ALERTS_CLIENT_ID } from './youtubeAlerts';

describe('YouTube alerts client ID', () => {
  it('ships a public OAuth web client ID, so a production build works without any environment variable', () => {
    expect(DEFAULT_YOUTUBE_CLIENT_ID).toMatch(/^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/);
  });

  it('is available to the app', () => {
    expect(YOUTUBE_ALERTS_CLIENT_ID).toMatch(/\.apps\.googleusercontent\.com$/);
  });

  it('contains no client secret or token in the source', () => {
    const source = readFileSync(new URL('./youtubeAlerts.ts', import.meta.url), 'utf8');
    expect(source).not.toMatch(/GOCSPX|client_secret|CLIENT_SECRET|ya29\.|AIza|Bearer /);
  });

  it('lets a build override the default, including turning the feature off with an empty value', () => {
    const source = readFileSync(new URL('./youtubeAlerts.ts', import.meta.url), 'utf8');
    expect(source).toMatch(/import\.meta\.env\.VITE_YOUTUBE_CLIENT_ID \?\? DEFAULT_YOUTUBE_CLIENT_ID/);
  });
});
