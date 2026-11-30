# Stream Overlay Studio

Design animated stream overlays in the browser and add them to OBS as a Browser Source. There is no backend or account: each overlay's settings are stored in its URL.

## Widgets

| Widget | What it shows |
|---|---|
| Countdown | A fixed duration or a target date and time, with an optional bar or ring |
| Social | Your accounts, rotating one at a time |
| Goal | Progress towards a target, such as subscribers or donations |
| Ticker | Scrolling announcements with an optional badge |

## Add an overlay to OBS

1. Open the Studio and pick a widget.
2. Edit the content, typography, colors and animation, or start from a preset.
3. Click **Copy OBS URL**.
4. In OBS, add a **Browser** source and paste the URL.
5. Set the source's width and height to the **OBS size** shown at the top of the Studio.

Things to know:

- **Changes need a new URL.** After editing an overlay, including a goal's current value, copy the URL again and replace the one in OBS.
- **Duration countdowns restart** each time OBS reloads the source. Use a target date and time to avoid that.
- **Local URLs only work while the local server runs.** For overlays you rely on, use a deployed copy of the Studio.
- **Anyone with the URL can read its contents,** so don't put private information in an overlay.
- **Fonts load from Google Fonts.** Without a connection, a system font is used.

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
```

### Layout

| Path | Contents |
|---|---|
| `index.html`, `src/editor/` | The Studio |
| `widget.html`, `src/widget/` | The overlay page that OBS loads |
| `src/config/` | Defaults, presets and fonts |
| `src/utils/` | URL encoding, input sanitizing and helpers |

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy.yml` tests, builds and publishes the site on every push to `main`.

1. Push this project to a GitHub repository on the `main` branch.
2. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Run the **Deploy to GitHub Pages** workflow from the **Actions** tab, or push again.

The build uses relative paths, so `dist/` also works on other static hosts.
