/**
 * OAuth client ID (type "Web application") for YouTube subscriber alerts. It is public, not a secret:
 * it is visible in every browser that loads the Studio. Never add a client secret here. This app is
 * static, so a secret would be public too, and the Google sign-in used here does not need one.
 *
 * The default below is this project's ID, so a production build works with no setup. Set
 * VITE_YOUTUBE_CLIENT_ID at build time to use your own, or set it empty to turn the feature off.
 * The ID only works from the origins listed in its Google Cloud project, and while that project is in
 * Google's Testing status only its approved test users can sign in. See docs/youtube-alerts.md.
 */
export const DEFAULT_YOUTUBE_CLIENT_ID = '404206489241-ht5o435b5d3tktt3lqmpoeuppre383lb.apps.googleusercontent.com';

export const YOUTUBE_ALERTS_CLIENT_ID: string = import.meta.env.VITE_YOUTUBE_CLIENT_ID ?? DEFAULT_YOUTUBE_CLIENT_ID;
