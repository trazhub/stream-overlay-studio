# VoxelOverlays desktop app (Windows)

The same Studio in its own window, with three conveniences that a web page cannot offer safely. It is a small native shell written in Rust with [Tauri](https://tauri.app), and it uses the WebView2 runtime that comes with Windows 10 and 11.

## What it does for you

| Instead of | The app |
| --- | --- |
| Copying the overlay link and pasting it into a new OBS Browser Source | **Add to OBS** creates the source for you, with the right link and size |
| Typing the OBS WebSocket password every time | Keeps it in **Windows Credential Manager** and reconnects when the app starts |
| Setting your overlays up again after closing | Keeps your designs and choices between launches |
| Signing in to Google in a tiny app window, which Google often refuses | Opens your **default browser** to sign in, then hands the result back to the app |
| Downloading new versions by hand | Checks GitHub for a newer version and installs it, once you click **Update now** |

Everything else in the Studio works as it does on the web, including test alerts, the events list and the credits roll.

## Download

Get the latest build from the [Releases page](https://github.com/trazhub/stream-overlay-studio/releases). Each file is built by GitHub Actions from this repository's source, and its SHA-256 checksum is in the release notes and in a `.sha256` file next to it. Check it before you run the file:

```powershell
Get-FileHash .\VoxelOverlays-0.1.0-windows-x64.exe -Algorithm SHA256
```

Releases are marked **pre-release** while the app is new. They are not code-signed, so Windows SmartScreen may warn the first time you run one.

## Add to OBS

1. Connect OBS (OBS: Tools → WebSocket Server Settings, then enter the password once and click **Connect**).
2. Pick a widget and click **Add to OBS** at the top.

The app asks OBS which scene is on air and creates a Browser Source there named `VoxelOverlays: <Widget>` (for example `VoxelOverlays: Alert`), at the widget's recommended size. Move it where you want it in OBS. Clicking the button again updates that source with your latest changes instead of making a copy.

It is deliberately careful:

- It only creates or changes sources whose name starts with `VoxelOverlays: `. A source of any other kind with the same name is left alone.
- It never deletes, starts or stops streaming or recording, or switches scenes. It sends only the few requests it needs (`GetCurrentProgramScene`, `GetInputList`, `GetSceneItemList`, `CreateInput`, `CreateSceneItem` and `SetInputSettings`), and a test checks that list.
- Alert, events and goal sources are set to keep running while hidden, so an alert is never missed. Timed widgets such as the credits restart when shown.
- The source's link points at the public Studio site (`https://studio.voxelport.in/widget.html`) and holds only the overlay's settings. OBS cannot open the app's own private address, so the app builds links for the public site. To use another host, build with `VITE_OVERLAY_HOST` set to its address.

## How the OBS password is kept

- The password is saved only after OBS has accepted it, and only if **Remember on this computer** is ticked (it is by default).
- It goes into **Windows Credential Manager**, under the name `VoxelOverlays`, readable by your Windows account. It is not written to the app's files, browser storage, a link, a log or the OBS event.
- The only value kept in browser storage is a yes/no for the Remember tick.
- **Disconnect and forget the password**, or unticking Remember, deletes it. You can also remove it yourself: open Windows' Credential Manager → Windows Credentials, and delete the entry whose name contains `VoxelOverlays`.
- The password is not the same as the Google sign-in. The YouTube access token is **not** saved by the app. It stays in memory only, as on the web.

## System tray

The app puts an icon in the Windows notification area (it may be under the **^** overflow arrow). **Closing the window with the X hides it to the tray instead of quitting**, so your OBS connection and YouTube alerts keep running. Left-click the icon to bring the window back, or right-click it for **Open VoxelOverlays** and **Quit**. Use **Quit** to really exit.

Things to know:
- The OBS password and the Google token are still held in memory only; hiding the window does not clear them, and quitting does.
- Starting the app a second time opens a second copy (there is no single-instance lock yet), so open the existing one from the tray instead.
- Whether Windows slows a hidden window enough to delay alerts over a long session has not been measured.

## Google sign-in in your browser

**Connect YouTube** opens your computer's default browser on a page of the public site (`https://studio.voxelport.in/desktop-signin.html`). You sign in with Google there, in a browser you already trust and are signed in to. Then the page hands the result back to the app, which is waiting on your own computer.

- The app listens only on `127.0.0.1` (this computer), on a random port, for **one** sign-in, and gives up after three minutes or when you click **Disconnect YouTube**.
- The link carries a one-time random code made by the app. It is not from Google, but the app accepts nothing without it.
- The access token travels in the body of a form post to the app, **never in a link**, so it is not in your browser history. The page does not keep it.
- The app checks that the request names its own address, comes from the site's page, and that the token carries the read-only YouTube permission. The first valid answer wins, and then the listener closes.
- It is the same Google client ID, permission and test-user limit as the web Studio. Nothing new was created in Google Cloud.
- As on the web, the token is kept in memory only and ends after about an hour. Reconnect after that.

## Updates

The app asks GitHub's public release list for the newest `desktop-v…` release when it starts (at most once every six hours, and you can turn that off) and when you click **Check for updates**. If there is a newer one, a bar offers **Update now**.

An update is installed only if it passes these checks:

1. It must come from this project's own releases on GitHub.
2. It must be a Windows program of a sensible size.
3. Its **ed25519 signature must match the public key built into the app** (`src-tauri/update-public-key.txt`). Only the matching private key can make such a signature. An unsigned file, a changed file, or one signed by another key is refused.

The app then moves the old file aside, puts the new one in its place (putting the old one back if that fails), starts it and quits. The page cannot choose what is installed, because the app asks GitHub again itself.

What GitHub learns: your network address and a user agent that names the app and version, as for any web request. Nothing else is sent. If GitHub says you have asked too often (it limits each network address), the app says so and you can try later.

The app must be in a folder you can write to, such as your Documents. If it is somewhere protected, it says so instead of failing.

## Releasing a new version (for maintainers)

Releases are made by GitHub Actions when you push a tag such as `desktop-v0.3.0` (it must match `version` in `src-tauri/Cargo.toml` and `tauri.conf.json`).

**One-time setup for signed updates.** The updater only installs signed releases, and signing needs the private key:

1. The key pair was made with the app's first updater release. The **public** key is in `src-tauri/update-public-key.txt`. The **private** key is a single line of base64 that was never put in this repository.
2. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**, name it `UPDATE_SIGNING_KEY`, and paste the private key.
3. Keep a copy of the key somewhere safe (a password manager). If it is lost, no future update can be signed for existing copies of the app, and people must download a new version by hand. If it leaks, anyone could sign a fake update, so replace the key: make a new pair, put the new public key in the repo, and release a version that people install by hand.

Without the secret a release is still published, but unsigned, and its notes say that copies of the app will not install it by themselves. The workflow refuses to publish a release signed with a key that does not match the public key in the repo.

## Safety design

The page inside the app can ask the Rust side to do only these things:

- read, save or delete one secret named `obs-password` (any other name is refused, and so is an empty or oversized value);
- sign in with Google in the default browser, or cancel that;
- read the app's version, check for a newer one, and install it (the page cannot choose the file);
- open one of this project's own GitHub pages in the browser (any other link is refused).

There is no file, shell or general network access.

- The window loads only the bundled Studio at `https://tauri.localhost`, a secure context (needed for the OBS login), and refuses to be navigated anywhere else.
- Commands are declared in `src-tauri/build.rs` and granted in `src-tauri/capabilities/default.json`.
- The Rust code has unit tests (`npm run desktop:test`), and the frontend side has tests with mocks (`npm test`).

## Build and run

You need Windows, [Rust](https://rustup.rs) (stable, MSVC toolchain), the Visual Studio **Build Tools with "Desktop development with C++"**, and Node.js. Windows 11 already includes WebView2.

```sh
npm ci
npm run desktop        # builds the web Studio, then builds and starts the app
npm run desktop:build  # builds only: src-tauri/target/release/voxeloverlays.exe
npm run desktop:test   # Rust tests
```

The finished `voxeloverlays.exe` (about 3.5 MB) is a single file. You can copy it anywhere and double-click it, or pin it to the taskbar. It is not code-signed, so Windows SmartScreen may warn the first time.

## Limits and what is not done

- **Windows only.** There is no installer and no automatic update. Build a new copy to update.
- **Google sign-in was tested with stand-ins, not a real Google account.** The hand-off between the page and the app is tested end to end in the real app, and the Google part is the same code the web Studio uses. While the Google app is in testing, only approved test users can sign in.
- **The updater has not yet updated a real install.** Its download, signature check and file swap are tested against a stand-in for GitHub, and the check is tested against GitHub's real release list. The first real update needs a signed release (see above).
- **Add to OBS needs the OBS connection** and adds to the scene that is on air. It does not position the source, and it never removes one.
- **A forced quit just after an edit can lose that last edit**, because the web view saves to disk a moment later. Closing the window normally saves it.
- **Tested** with a stand-in for OBS and a placeholder password in the real built app. It has **not** been tested against a real OBS instance by this work.
