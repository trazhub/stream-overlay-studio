# VoxelOverlays

Design animated stream overlays in the browser and add them to OBS as a Browser Source. There is no backend and no account of your own: each overlay's settings are stored in its URL. A few optional features sign in to another service (Twitch, or Google for YouTube alerts); those sign-ins go straight from your browser to that service.

## Widgets

| Widget | What it shows |
|---|---|
| Countdown | A fixed duration or a target date and time, with an optional bar or ring |
| Social | Your accounts, rotating one at a time |
| Goal | Progress towards a target, such as subscribers or donations |
| Ticker | Scrolling announcements with an optional badge |
| Alert | A new-subscriber alert in a corner of the stream (YouTube, see [docs](docs/youtube-alerts.md)) |
| Events | A list of the most recent subscriber alerts. Test entries are tagged TEST |
| Credits | End-of-stream credits that scroll up, from names you type in. No account needed |

## Add an overlay to OBS

1. Open the Studio and pick a widget.
2. Edit the content, typography, colors and animation, or start from a preset.
3. Click **Copy OBS URL**.
4. In OBS, add a **Browser** source and paste the URL.
5. Set the source's width and height to the **OBS size** shown at the top of the Studio.

Things to know:

- **Skip the copy and paste** with **Add to OBS** (connect OBS first). It creates or updates the Browser Source for you.
- **Changes need a new URL.** After editing an overlay, copy the URL again and replace the one in OBS. The goal widget can instead [update live](#update-a-goal-live).
- **Duration countdowns restart** each time OBS reloads the source. Use a target date and time to avoid that.
- **Local URLs only work while the local server runs.** For overlays you rely on, use a deployed copy of the Studio.
- **Anyone with the URL can read its contents,** so don't put private information in an overlay.
- **Fonts load from Google Fonts.** Without a connection, a system font is used.

## Update a goal live

Goal changes can appear in OBS as you make them. This is free and needs no account: the Studio talks to the WebSocket server built into recent versions of OBS, on the same computer.

1. In OBS, open **Tools → WebSocket Server Settings**, enable the server and note the password.
2. In the Studio's **Goal** tab, enter the password and click **Connect**.
3. Click **Copy OBS URL** and paste it into your goal's Browser Source. You only need to do this once.
4. Edit the goal. OBS follows without reloading the source.

If the connection fails, check that your browser lets the site reach apps on your computer. The Studio expects the default port, 4455. The password is kept in the tab's memory only and is never saved, so type it again and click **Connect** after you reload or close the Studio. See [docs/youtube-alerts.md](docs/youtube-alerts.md#security-and-privacy-tradeoffs).

## Show your Kick subscribers

Set **Goal type** to **Subscribers** and **Count from** to **Kick** in the **Goal** tab, enter a channel name and click **Start**. **Current** is filled in with the channel's active subscribers every 5 minutes. Kick's public API has no follower count. The site owner needs the relay below, with two more secrets from an app made at [kick.com/settings/developer](https://kick.com/settings/developer):

```sh
cd worker
npx wrangler@4 secret put KICK_CLIENT_ID
npx wrangler@4 secret put KICK_CLIENT_SECRET
```

## Show your YouTube subscribers

When the site owner has set up the relay below, set **Count from** to **YouTube** in the **Goal** tab, enter your channel handle and click **Start**. **Current** is filled in every 5 minutes. To see it in OBS, also [connect live updates](#update-a-goal-live), and keep both the Studio and OBS open.

YouTube rounds public counts above 1,000 down to three digits, so 12,345 shows as 12,300.

### Set up the relay (site owner)

The relay is a Cloudflare Worker in `worker/` that holds one YouTube API key, so visitors don't need their own. It fits Cloudflare's free plan. All visitors share the key's daily YouTube quota.

1. Create a free [Cloudflare account](https://dash.cloudflare.com/sign-up).
2. In `worker/wrangler.toml`, set `ALLOWED_ORIGIN` to your site's origin. Separate several with commas.
3. Deploy it:
   ```sh
   cd worker
   npx wrangler@4 login
   npx wrangler@4 deploy
   ```
4. Put the address it prints in `src/config/relay.ts`, then deploy the site.
5. In the [Google Cloud console](https://console.cloud.google.com/), enable **YouTube Data API v3** and create an API key restricted to that API, without a website restriction.
6. Store the key as a secret. The command asks for it, so it stays out of your files:
   ```sh
   npx wrangler@4 secret put YOUTUBE_API_KEY
   ```

## Two goals at once

The **Goal** tab holds **Goal 1** and **Goal 2**. Each has its own settings, its own **Count from** choice (manual, Twitch, YouTube or Kick) and its own OBS URL. **Goal type** picks followers or subscribers; only Twitch and manual goals can count followers. Add one Browser source for each. One OBS connection updates both.

## Show your Twitch followers or subscribers

In the **Goal** tab, set **Count from** to **Twitch**, then click **Connect Twitch** and sign in. **Current** is filled in with your follower count every minute. The standard title and suffix change to followers; your own text is kept. To see it in OBS, also [connect live updates](#update-a-goal-live), and keep both the Studio and OBS open.

For paid subscribers, set **Goal type** to **Subscribers**. Twitch then asks for one permission to read your channel's subscriptions, which only Affiliates and Partners can have. A follower goal asks for no extra permissions, and its token is saved only in your browser until it expires or you click **Disconnect Twitch**.

If you host your own copy, register a **Public** app in the [Twitch developer console](https://dev.twitch.tv/console) with your `studio.html` address as the redirect URL, and put its Client ID in `src/config/twitch.ts`.

## New-subscriber alerts on YouTube

The **Alert** tab shows a themed alert in a corner of your stream when someone new subscribes. The **Events** tab lists the most recent ones, and **Credits** rolls end-of-stream credits from names you type. All three are free and need no server.

- **Only public subscriptions can be seen**, and YouTube has no push notification, so the Studio checks about once a minute. Alerts are not instant, and the Studio tab must stay open.
- **Existing subscribers do not alert.** The first check after you connect only records who is already subscribed.
- **Test and sample data is always tagged.** The **Send test alert to OBS** button sends a made-up subscriber marked **TEST**, and the Studio preview shows entries marked **SAMPLE**. Real subscribers never carry a tag.
- **Sign-in is optional, read-only and kept in memory.** Connecting YouTube asks Google for the `youtube.readonly` permission. The access token is never saved, put in a URL or sent to a server of ours; it ends when you reload or close the Studio, and **Disconnect YouTube** revokes it. The Alert tab shows which channel you signed in with, so you can confirm it before going live.
- **Your OBS password is not saved either.** It lives in the tab's memory, so after a reload or when you close the Studio, type it and click **Connect** again. See the [privacy policy](privacy.html) and [docs/youtube-alerts.md](docs/youtube-alerts.md#security-and-privacy-tradeoffs) (this also covers an older saved password).
- **Sign-in is currently limited to approved test users.** The Google app this project ships with is in Google's *Testing* status, so only Google accounts added as test users can sign in. If you host your own copy, use your own client ID (below).
- **Names are shown on your stream.** The overlays show each new subscriber's public name, so viewers and recordings can see it.

The shipped client ID is public and is the default in `src/config/youtubeAlerts.ts`. To use your own, create a **Web application** OAuth client in Google Cloud with your Studio's address as an authorized JavaScript origin, then put its ID in that file or set `VITE_YOUTUBE_CLIENT_ID` when building. Never add a client secret: this app is static and does not need one. Full setup, limits, error handling and security tradeoffs are in [docs/youtube-alerts.md](docs/youtube-alerts.md).

## Desktop app (Windows)

Prefer buttons to copy and paste? The **desktop app** is the same Studio in its own window, built in Rust. **Add to OBS** creates the Browser Source in your scene for you, your OBS password is kept in Windows Credential Manager so it is typed once, and it reconnects to OBS when it starts. **[Download the first build](https://github.com/trazhub/stream-overlay-studio/releases/tag/desktop-v0.1.0)** (a pre-release: unsigned, Windows only), or build it yourself with `npm run desktop`. See [docs/desktop-app.md](docs/desktop-app.md) for setup, what is stored, and its limits. **Connect YouTube** signs in with Google in your default browser, the app lives in the **system tray** (closing the window hides it so alerts keep running), and it can **update itself** (checking GitHub, and installing only releases signed by the author).

## Saving your work

The Studio keeps a draft of each widget in your browser's local storage. Use **Export** to save the current widget as a JSON file and **Import** to load it again.

## Development

Requires Node.js 26, the version the deploy workflow uses.

```sh
npm ci
npm run dev        # local development server
npm test           # unit tests
npm run build      # typecheck and build into dist/
npm run preview    # serve the build
npm run desktop    # build and start the Windows desktop app (needs Rust)
```

To try YouTube alerts locally you can put `VITE_YOUTUBE_CLIENT_ID=<your client ID>` in `.env.local`, which git ignores. It is optional, since a default is built in. The tests use mocks and need no account, credentials or OBS.

### Layout

| Path | Contents |
|---|---|
| `index.html`, `src/home/` | The home page |
| `studio.html`, `src/editor/` | The Studio |
| `widget.html`, `src/widget/` | The overlay page that OBS loads |
| `src/config/` | Defaults, presets and fonts |
| `src-tauri/` | The Windows desktop app (Rust) |
| `src/utils/` | URL encoding, input sanitizing, YouTube and OBS helpers |
| `docs/` | Longer guides, such as [YouTube alerts](docs/youtube-alerts.md) |

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy.yml` tests, builds and publishes the site on every push to `main`. On pull requests it only tests and builds, so use a branch and a pull request to check a change before it goes live.

1. Push this project to a GitHub repository on the `main` branch.
2. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Run the **Deploy to GitHub Pages** workflow from the **Actions** tab, or push again.

The build uses relative paths, so `dist/` also works on other static hosts. For YouTube alerts, your deployed address must be an authorized JavaScript origin of the Google client ID in use.

## License

[MIT](LICENSE)
