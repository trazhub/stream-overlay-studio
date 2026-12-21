# VoxelOverlays desktop app (Windows)

The same Studio in its own window, with three conveniences that a web page cannot offer safely. It is a small native shell written in Rust with [Tauri](https://tauri.app), and it uses the WebView2 runtime that comes with Windows 10 and 11.

## What it does for you

| Instead of | The app |
| --- | --- |
| Copying the overlay link and pasting it into a new OBS Browser Source | **Add to OBS** creates the source for you, with the right link and size |
| Typing the OBS WebSocket password every time | Keeps it in **Windows Credential Manager** and reconnects when the app starts |
| Setting your overlays up again after closing | Keeps your designs and choices between launches |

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

## Safety design

The page inside the app can ask the Rust side to do exactly three things, and nothing else: read, save or delete one secret named `obs-password`. Any other name is refused, and so is an empty or oversized value. There is no file, shell or general network access.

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
- **Google sign-in inside the app is untested and may be refused.** Google blocks many sign-ins from embedded windows. Until a proper desktop sign-in exists, use the web Studio at `https://studio.voxelport.in` for YouTube alerts. A proper version would use the system browser with a Google **Desktop** client ID that you create, and it is not built.
- **Add to OBS needs the OBS connection** and adds to the scene that is on air. It does not position the source, and it never removes one.
- **A forced quit just after an edit can lose that last edit**, because the web view saves to disk a moment later. Closing the window normally saves it.
- **Tested** with a stand-in for OBS and a placeholder password in the real built app. It has **not** been tested against a real OBS instance by this work.
