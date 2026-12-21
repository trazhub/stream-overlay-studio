# YouTube new-subscriber alerts

A free alert that appears in a corner of your stream when someone new subscribes to your YouTube channel. It uses the YouTube Data API directly from the Studio. There is no server, no paid service and no client secret.

## Availability and Google policy notes

- **Sign-in is limited to approved test users for now.** The Google OAuth app is in Google's *Testing* publishing status. Only Google accounts added as test users in the Google Cloud project can sign in, and others are refused or see an unverified-app warning. Moving to public use is a separate step in Google Cloud (publishing and any verification Google requires) and has not been done here.
- **Policy check, not a compliance claim.** Google's API Services User Data Policy sets "Limited Use" rules for sensitive and restricted scopes, and the YouTube API Services Developer Policies set their own rules. Checked against the code: data is used only for the alert and events features; there is no server, so nothing is transferred to us or to third parties and no human at VoxelOverlays can read it; there are no ads; only one read-only scope is requested; and a Disconnect button revokes the token. Whether the `youtube.readonly` scope counts as sensitive or restricted, which exact disclosure wording Google wants, and the YouTube rules on storing and showing subscriber data were not confirmed from Google's pages. They must be checked before publishing the app.

## What to expect (read this first)

- **Only public subscriptions appear.** YouTube lists a channel's subscribers only if they chose to make their subscriptions public. Anyone with a private subscription never triggers an alert. Your real subscriber count can therefore be higher than the alerts you see.
- **It is not instant.** YouTube has no push notification for new subscribers. The Studio asks YouTube about once a minute, so an alert can arrive a minute or more after the subscription. After errors it waits longer (see [Errors and backoff](#errors-and-backoff)).
- **The Studio tab must stay open** and connected to OBS. The alert is produced in the Studio tab and sent to OBS from there.
- **Existing subscribers never alert.** The first successful check after you connect only records who is already subscribed. Only subscribers who appear after that alert.
- **A returning subscriber does not alert twice** in the same session, because alerts are remembered by the subscriber's channel ID. Disconnecting and connecting again starts over from a fresh baseline.
- **Bursts are capped.** At most 5 alerts come from one check, newest kept. The overlay queues at most 20 and shows them one at a time.
- Checks use YouTube API quota (the free daily allowance is shared with anything else using your Google Cloud project). If it runs out, the Studio waits at least 30 minutes before trying again.

## Use it

1. In the Studio, open the **Alert** tab. Choose a **Corner**, headline, distance from the edge, theme and timing. The preview plays a sample alert on a loop.
2. Click **Copy OBS URL** and add it as a Browser Source sized **1920 × 1080** (the recommended size), so the corner you chose is a corner of your stream.
3. Connect OBS in the **Live updates in OBS** box (enable Tools → WebSocket Server Settings in OBS first).
4. Click **Send test alert to OBS**. A "Test Subscriber" alert should appear in the source.
5. Click **Connect YouTube (read-only)** and approve the Google consent screen. The Studio then shows "Watching for new public subscribers".

Keep the same OBS Browser Source URL: it contains a random ID that routes alerts to that source only. **Reset** keeps that ID.

## Events list and credits

Two more free overlays work alongside the alert. Neither connects to any account.

- **Events** (Events tab) lists the most recent subscriber alerts, newest first, 1 to 10 entries. It is its own Browser Source with its own URL, fed by the same alerts. The Studio preview shows made-up entries tagged **SAMPLE**. In OBS the list starts empty, fills as alerts arrive, and is cleared when the source reloads or refreshes (entries are not saved).
- **Credits** (Credits tab) scrolls the title and sections you type in, at a speed you choose, once or on a loop. Names are plain text; nothing is fetched. Use a tall source (the recommended size is 1080 high) and a transparent background.

### Mock versus live

- Test alerts (the **Send test alert to OBS** button) carry a mock flag. The alert card and the events list show a **TEST** tag on them. In the Studio preview, the sample entries are tagged **SAMPLE**.
- Real subscribers found by YouTube never carry the flag. A viewer cannot fake the tag, because it is set by the Studio and is separate from the name text.
- The flag only decides the tag. It does not change how an alert is delivered.

## Setting it up on your own copy (site owner)

The shipped code includes this project's public client ID (`DEFAULT_YOUTUBE_CLIENT_ID` in `src/config/youtubeAlerts.ts`), so **Connect YouTube** works from the origins that ID allows. It only accepts that project's approved test users until Google publishes the app. If you host your own copy, replace it with your own ID (below), or set `VITE_YOUTUBE_CLIENT_ID` empty to hide the sign-in. The test alert works without any ID.

You do this in Google Cloud yourself; nothing in this repo does it for you.

1. Create a Google Cloud project and enable **YouTube Data API v3**.
2. Configure the OAuth consent screen. The only scope needed is `https://www.googleapis.com/auth/youtube.readonly`.
3. Create an OAuth client ID of type **Web application**. Add your deployed Studio origin (for example `https://studio.example.com`) under **Authorized JavaScript origins**. For local testing, also add `http://localhost:5173`.
4. Put the client ID in `DEFAULT_YOUTUBE_CLIENT_ID` in `src/config/youtubeAlerts.ts`, or set `VITE_YOUTUBE_CLIENT_ID` when building (a build-time value wins over the default). A client ID is public.
5. **Never create or paste a client secret.** This app is static, so a secret would be visible to everyone. The sign-in flow used here (Google Identity Services token model) does not need one.

While the consent screen is in "Testing" status, only listed test users can sign in and tokens may be shorter-lived. Publishing the app for general use may require Google verification for the sensitive scope; that review is Google's process and is not automated here.

## How it works

```
Studio tab (your browser)                                OBS
  Google sign-in popup ──► access token (memory only)
  every ~60 s: GET subscriptions?myRecentSubscribers=true
        │  new channel IDs not seen since baseline
        ▼
  OBS WebSocket ws://127.0.0.1:4455 ──► obs-browser emit_event ──► window event in alert source
                                                                   (name + random overlay ID only)
```

- **Scope:** `youtube.readonly`. The YouTube API accepts four scopes for listing subscribers (`youtube`, `youtubepartner`, `youtube.readonly`, `youtube.force-ssl`); this is the narrowest that can read them. It can still read other data in your YouTube account, such as your playlists and subscriptions. It cannot change anything.
- **Request:** `subscriptions.list` with `myRecentSubscribers=true`, `part=subscriberSnippet`, `maxResults=50`. Results are newest first. The token goes in an `Authorization` header, never the URL.
- **Delivery:** the existing OBS WebSocket + `obs-browser` `emit_event` pattern that live goal updates already use, with its own event name (`overlay-studio:alert`). The event carries the subscriber's public channel name and ID plus the overlay's random ID. It carries no token.
- **Display:** the overlay validates the event, ignores events for other overlays, removes control and direction-override characters from the name, limits it to 60 characters, drops duplicates and shows one alert at a time.

## Errors and backoff

| Situation | What the Studio does |
| --- | --- |
| Network problem, YouTube 5xx | Retries after 1, 2, 4, 8 minutes, then every 15 minutes at most. Resets after a good check. |
| Rate limited (429) | Same backoff. |
| Daily quota used up | Waits at least 30 minutes between tries. |
| Access expired or revoked (401) | Stops and asks you to connect again. Google tokens last about an hour, so expect to reconnect hourly. |
| Permission refused (403) | Stops and asks you to connect again. |
| OBS not connected when an alert is found | The alert cannot be delivered; the panel counts it as missed. |

A failed check never alerts and never loses your baseline: when YouTube recovers, only genuinely new subscribers alert.

## Known limits and untested risks

- **Window of 50.** Only the newest 50 public subscribers are fetched per check. If more than 50 people subscribe between two checks, the extra ones are missed. If an existing subscriber leaves or goes private, an older one may slide into view; the tracker ignores entries that sit below an already-known subscriber, so this does not raise a false alert.
- **Background tabs.** Browsers slow timers in hidden tabs (typically to about once a minute, or less after several minutes). Keep the Studio tab visible or in its own window for best timing.
- **Inactive OBS sources.** If a Browser Source is not in a visible scene and is set to shut down when not visible, it can miss alerts sent in that moment. Keep the source in an active scene, or turn off "Shutdown source when not visible".
- **No delivery receipt.** "Sent" means OBS accepted the event over its WebSocket, not that a source displayed it.
- **Popup blockers.** Google's script loads on the first click, so a very slow load or a strict blocker can stop the sign-in popup. Click Connect again.
- **Not verified in a real session:** Google consent and real YouTube responses, OBS delivery, and how every preset looks with the new widgets.

## Security and privacy tradeoffs

- **Token in memory only.** The access token lives in the Studio tab's JavaScript memory. It is not written to `localStorage`, `sessionStorage`, cookies, URLs, logs, the OBS Browser Source URL, or the OBS event. Reloading or closing the tab discards it, so you must connect again. That is the cost of not persisting it. **Disconnect YouTube** also asks Google to revoke the token.
- **No refresh token, no secret.** Without a backend, a long-lived refresh token cannot be kept safely, so access always ends within about an hour.
- **Third-party script.** Connecting loads Google's sign-in script from `accounts.google.com`, only when you click Connect. The Studio's Content-Security-Policy allows that one address for scripts, styles and frames. If you never connect, nothing is loaded.
- **Scope breadth.** `youtube.readonly` is read-only but not limited to subscribers. Revoke it any time in your Google account's third-party access settings.
- **Subscriber names are untrusted text.** They come from viewers. The overlay renders them as plain text after cleaning them, never as HTML.
- **Public data to OBS.** The names and channel IDs sent to OBS are already public on YouTube. They travel only over the local WebSocket on your computer.
- **Anyone who can open your OBS WebSocket could raise fake alerts.** Use an OBS WebSocket password.
- **OBS WebSocket password: memory only.** The Studio keeps the password you type in the *Live updates in OBS* box in the tab's memory, and nowhere else. It is not written to `localStorage`, `sessionStorage` or any other storage, and it is not sent anywhere except to OBS on your own computer. The same connection carries goal updates and alerts, so this applies to both.
  - **Reconnect behaviour changed.** Before, the Studio saved the password and reconnected by itself after a reload. Now it does not: **after you reload or close the tab, type the password and click Connect again.** While the tab stays open nothing changes. If OBS restarts or the connection drops, the Studio keeps retrying every 5 seconds with the password already in memory, and **Disconnect** forgets it.
  - **An older saved password is left alone.** A Studio version before this change may have saved the password in your browser. The new code does not read, use, migrate or delete it. If you want it gone, clear this site's data in your browser settings (or remove the `overlay-studio:obs-password` entry in the browser's developer tools).
- The Twitch token is kept in `localStorage` by the existing Twitch goal feature. The YouTube alert token deliberately does not follow that pattern.

## Testing

`npm test` covers, with mocked `fetch`, timers and Google sign-in (no real credentials or network):

- request shape (header-only token, scope, `myRecentSubscribers`), error classification, and token never appearing in errors;
- baselining, deduplication, burst capping, reset;
- backoff, quota wait, auth-loss stop, stop-after-stop;
- OBS event round trip, other-overlay filtering, malformed input, name cleaning;
- the alert widget's config defaults, validation, corner choice and URL round trip;
- the OBS socket reporting whether an event was actually sent;
- the Google sign-in wrapper (scope requested, declined, closed popup, missing scope).

Not covered automatically: the real Google consent popup and real YouTube data. Those need a real client ID and account, which this work did not create. Verify them yourself with the steps in [Use it](#use-it).
