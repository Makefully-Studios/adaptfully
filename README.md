# Adaptfully

Platform abstraction and Wrapfully deploy client for Makefully games.

- **Adaptfully runtime** — shared auth and platform services via `adaptfully.register()` / `adaptfully.get()`
- **Adaptfully pipeline** — prebuild, build, and deploy stages driven by `config.platforms`
- **Wrapfully deploy** — zip-and-post client for building desktop, mobile, and Steam packages

## Install

```bash
npm install @makefully/adaptfully
```

Maintainers: see [PUBLISHING.md](PUBLISHING.md) for npm trusted publishing setup.

## Adaptfully runtime

Games register platform services before load and retrieve them in-game. Adaptfully applies platform registrations during **prebuild** — games compile a neutral `deploy/` folder, then Adaptfully writes `output/<platform>-prebuild/` with the correct auth and plugin scripts injected into HTML.

### Pipeline stages

```bash
# wrapfully.json (gitignored) or env — Showfully PAT required for build/deploy/release:
#   { "accessToken": "sfpat_…", "server": "https://make.makefullystudios.com/" }
#   optional: "encrypt": true

export SHOWFULLY_PAT=sfpat_…
adaptfully prebuild web                       # deploy/ → output/web-prebuild/ (local only)
adaptfully build steam                        # Yap /yap/wrapfully chore → artifact zip
adaptfully deploy web --deployment web-prod   # Yap deploy chore
adaptfully release android --encrypt          # optional envelope encryption
adaptfully release steam,android,ios          # sequential platforms; each → output/<platform>/
adaptfully release --platforms steam,android  # same, flag form
adaptfully steam-publish                      # one-time: log in with steamcmd → assets/meta/deployments/steam/steam.json
adaptfully epic-publish                       # one-time: BPT client id/secret → assets/meta/deployments/epic/epic.json
```

| Stage | What it does |
|-------|----------------|
| `prebuild` | Copy `deploy/` to `output/<platform>-prebuild/` and inject registrations into `config.htmlInjections` |
| `build` | Prebuild, then submit a **Showfully Yap** `wrapfully` chore (PAT required); poll until the artifact zip returns |
| `deploy` | Submit a Yap deploy chore with the prior build artifact + deployment credentials |
| `release` | Yap release chore (build + configured deployments on Wrapfully) |
| `steam-publish` | One-time local setup: install steamcmd, interactive login, write the `steam` deployment's `steam.json` (also updates `.gitignore`) |
| `epic-publish` | One-time local setup: write the `epic` deployment's BPT `epic.json` (also updates `.gitignore`) |
| `google-publish` | One-time local setup: import a Play Console service-account JSON into the `android` deployment folder (also updates `.gitignore`) |
| `apple-publish` | One-time local setup: write App Store Connect credentials into the `ios` deployment folder (also updates `.gitignore`) |
| `android-keystore` | One-time local setup: generate debug/release keystores and write `android` `build.json` (also updates `.gitignore`) |
| `apple-signing` | One-time local setup: CSR → Apple `.cer` → `.p12` / provisioning profiles under `ios/apple/` (also updates `.gitignore`) |

Comma-separated platforms (or `--platforms`) run **sequentially**. Build/deploy/release extracts always go to `output/<platform>/` so sibling results are not overwritten; only that folder’s prior `artifacts/` / status files are cleared before each extract.

**Server** means the Showfully Yap base (`SHOWFULLY_SERVER` / `wrapfully.json` `showfullyServer` or `server`), default `https://make.makefullystudios.com/`. Wrapfully workers claim chores with a separate service token.

**Encryption (optional):** `--encrypt` or `"encrypt": true` wraps the chore to the Makefully Wrapfully fleet public key (override with `--encrypt-public-key`). Results are decrypted locally with an ephemeral `resultPriv` kept only for that chore.

First-time walkthroughs (manual steps + helper skip markers): [docs/credentials/](docs/credentials/README.md).

`wrapfully-deploy` is a compatibility alias for `adaptfully deploy` when invoked with a Wrapfully builder name (`steam`, `win`, `android`, etc.).

### Platforms vs. deployments

A **platform** (`config.platforms.<key>`) describes *how* to build — registrations, packager, and the Wrapfully builder. A **deployment** describes *where* a build is sent, along with the credentials for that target. This lets a single build fan out to several targets of the same platform type (for example, a staging and a production SFTP host).

- A platform may declare `"deployments": ["<key>", ...]`. Each key maps to a credential folder at `assets/meta/deployments/<key>/`.
- If a platform has no `deployments` array, the platform key itself is the single default deployment key (so `steam` → `assets/meta/deployments/steam/`).
- `adaptfully deploy <platform>` prebuilds once, then sends to Wrapfully once per deployment. `--deployment <key>` narrows it to one.
- `adaptfully release <platform> --deployment <key>` packages only that credential folder, rewrites the uploaded `package.json` deployments list to match, and sets `wrapfully.json` `deploymentKey` so Wrapfully fans out to that key only.
- Only the selected deployment's folder is shipped in each zip (as `meta/publish/` for deploy, or `meta/deployments/<key>/` for release), so other targets' credentials never travel with a build.

```json
"config": {
  "platforms": {
    "web":       { "registrations": { "auth": "google-auth" }, "deployments": ["web-testing", "web-prod"] },
    "steam":     { "packager": "electron", "registrations": { "auth": "steam-auth" } },
    "steam-dev": { "packager": "electron", "registrations": { "auth": "steam-auth" }, "deployments": ["steam"] }
  }
}
```

> **Back-compat:** projects with no `assets/meta/deployments/` directory keep the legacy behavior — the entire `assets/meta/` tree (including `assets/meta/publish/`) is shipped as `meta/`, and a single set of credentials is read from `meta/publish/`.

Place `<!-- adaptfully -->` / `<!-- /adaptfully -->` markers in your HTML templates where registrations should be injected (typically between split bundle scripts, before `account.js` runs). **Do not also inline Adaptfully auth scripts at game compile time** — prebuild/release owns the marker block for each platform.

```javascript
// Injected into deploy/index.html for the target platform (before game code):
adaptfully.register('auth', adaptfully.auth.Google);

// In-game:
const platform = adaptfully.get('auth');
platform.login(function (result) { /* ... */ });
```

### Storage plugins

| Plugin key | Registration | Runtime |
|------------|--------------|---------|
| `localStorage` | `adaptfully.register('storage', adaptfully.storage.LocalStorage())` | Sync key/value storage in the browser |
| `indexedDB` | `adaptfully.register('storage', adaptfully.storage.IndexedDB())` | Async key/value storage for larger payloads |

In-game:

```javascript
const storage = adaptfully.get('storage');
storage.set('playerName', 'Ada');
storage.getObject('currentGame');
```

### Analytics plugins

| Plugin key | Registration | Runtime |
|------------|--------------|---------|
| `http-analytics` | `adaptfully.register('analytics', adaptfully.analytics.Http())` | Batches events to a first-party collector URL |
| `noop-analytics` | `adaptfully.register('analytics', adaptfully.analytics.Noop())` | Same API; no network (dev / opt-out builds) |

Register under the `analytics` key (same pattern as `auth` / `storage`). Point the HTTP plugin at your collector via Adaptfully **config**:

| Config key | Purpose |
|------------|---------|
| `analyticsEndpoint` | `POST` URL for event batches (required for HTTP) |
| `analyticsGameId` | Game id stamped on payloads (falls back to `window.gameConfig.id`) |
| `analyticsEnabled` | Set `false` to disable without swapping plugins |
| `analyticsPlatform` / `analyticsAppVersion` | Optional overrides; otherwise `window.gameConfig` |

In-game:

```javascript
const analytics = adaptfully.get('analytics');
analytics.setContext({ channel: 'web' });
analytics.identify(accountId); // opaque id only — no emails
analytics.track('game_start', { mapId: 28, players: 1 });
analytics.optOut(); // persists via storage when registered
```

Games should call `adaptfully.has('analytics')` before `get` during rollout if older builds may omit the registration. Prefer named product events over fake page paths. Do not branch on Steam vs Capacitor for delivery — the HTTP plugin works across shells.

### Auth plugins

| Plugin key | Registration | Runtime |
|------------|--------------|---------|
| `google-auth` | `adaptfully.register('auth', adaptfully.auth.Google)` | Web (Google Identity Services) |
| `steam-auth` | `adaptfully.register('auth', adaptfully.auth.Steam)` | Steam / Electron (via [steamworks.js](https://github.com/ceifa/steamworks.js)) |
| `epic-auth` | `adaptfully.register('auth', adaptfully.auth.Epic)` | Epic Games Store / Electron (launcher exchange code, or Dev Auth on `epic-dev`) |
| `social-auth` | `adaptfully.register('auth', adaptfully.auth.Social)` | Capacitor (via [@capgo/capacitor-social-login](https://github.com/Cap-go/capacitor-social-login)) |
| `dev-auth` | `adaptfully.register('auth', adaptfully.auth.Dev)` | Local / testing |

### Payments plugins

| Plugin key | Maturity | Registration | Runtime |
|------------|----------|--------------|---------|
| `paypal-payments` | Supported | `adaptfully.register('payments', adaptfully.payments.PayPal())` | Web — PayPal JS Web SDK v6 |
| `unlocked-payments` | Supported | `adaptfully.register('payments', adaptfully.payments.Unlocked())` | Paid-upfront / unlock-all (no checkout) |
| `stripe-payments` | **Beta** | `adaptfully.register('payments', adaptfully.payments.Stripe())` | Web — Stripe.js |
| `apple-payments` | **Beta** | `adaptfully.register('payments', adaptfully.payments.Apple())` | iOS Capacitor IAP |
| `google-play-payments` | **Beta** | `adaptfully.register('payments', adaptfully.payments.GooglePlay())` | Android Play Billing |
| `steam-payments` | **Beta** | `adaptfully.register('payments', adaptfully.payments.Steam())` | Steamworks IAP / DLC |

```javascript
const payments = adaptfully.get('payments');
if (payments.isAvailable()) {
    const result = await payments.buy({ item: 'combo' });
}
if (payments.grantsAllAccess()) {
    // seed local entitlements; optionally sync your backend
}
```

Games own create/capture/verify endpoints — Adaptfully does not host payments. Full shared contract and **per-provider server setup** are in [`docs/payments.md`](docs/payments.md).

### Host plugins

| Plugin key | Registration | Runtime |
|------------|--------------|---------|
| `springroll-host` | `adaptfully.register('host', adaptfully.host.Springroll())` | SpringrollContainer / Bellhop |
| `car-host` | `adaptfully.register('host', adaptfully.host.Car())` | Capacitor parked games (Android Auto / AAOS; requires `carGames`) |
| `noop-host` | `adaptfully.register('host', adaptfully.host.Noop())` | Local / no shell |

See [`docs/host.md`](docs/host.md) for the shared host contract and SpringRoll migration notes.

### Capture plugins

| Plugin key | Registration | Runtime |
|------------|--------------|---------|
| `webview-capture` | `adaptfully.register('capture', adaptfully.capture.Webview())` | Capacitor iOS via Wrapfully `@makefully/capacitor-screenshot` (`WKWebView.takeSnapshot`) |
| `electron-capture` | `adaptfully.register('capture', adaptfully.capture.Electron())` | Electron / Steam via `webContents.capturePage` IPC (Adaptfully-generated preload) |
| `noop-capture` | `adaptfully.register('capture', adaptfully.capture.Noop())` | Always `null` — Notefully falls through to DOM/`html-to-image` |

Shared contract:

```js
const capture = adaptfully.get('capture');
const dataUrl = await capture.screenshot(); // PNG data URL or null
```

Wire into [Notefully](https://www.npmjs.com/package/@makefully/notefully) with the host `capture` hook (and optional `onBeforeCapture` to redraw WebGL):

```js
Notefully.init({
  // …
  onBeforeCapture: async () => { engine.render(); },
  capture: async () => {
    if (!adaptfully.has('capture')) {
      return null;
    }
    return adaptfully.get('capture').screenshot();
  },
});
```

**`webview-capture` requires `packager: "capacitor"`.** Wrapfully installs the vendored screenshot plugin when `registrations` include `webview-capture` (build spec `webviewCapture: true`). On Android the plugin returns unsupported so Notefully uses DOM capture (no MediaProjection permission sheet).

**`electron-capture` requires `packager: "electron"`.** Prebuild writes `preload.js` (merged with steam-auth when both are registered) and an `ipcMain` handler in `main.js`.

### Files plugins

| Plugin key | Registration | Runtime |
|------------|--------------|---------|
| `web-files` | `adaptfully.register('files', adaptfully.files.Web())` | Browser `<input type="file">`; save via `showSaveFilePicker` or download fallback |
| `electron-files` | `adaptfully.register('files', adaptfully.files.Electron())` | Electron `dialog.showOpenDialog` / `showSaveDialog` via Adaptfully-generated preload IPC |
| `capacitor-files` | `adaptfully.register('files', adaptfully.files.Capacitor())` | Capawesome FilePicker for open; Filesystem + Share for save/export |
| `noop-files` | `adaptfully.register('files', adaptfully.files.Noop())` | Always `null` |

Shared contract (system dialogs only — no drag-and-drop):

```js
const files = adaptfully.get('files');

// Cancel → null
const opened = await files.open({
  types: ['application/json', 'image/*'],
  multiple: false,
});
// { files: [{ name, mimeType, size, blob }] }

const saved = await files.save({
  name: 'export.json',
  mimeType: 'application/json',
  blob, // Blob | ArrayBuffer | Uint8Array
});
// { name } on success; null if cancelled / unsupported
```

**`electron-files` requires `packager: "electron"`.** Prebuild merges files IPC into the same `preload.js` / `main.js` as steam-auth, capture, and EOS when those are also registered.

**`capacitor-files` requires `packager: "capacitor"`.** Wrapfully installs `@capawesome/capacitor-file-picker`, `@capacitor/filesystem`, and `@capacitor/share` when `registrations` include `capacitor-files` (build spec `filePicker: true`). Save writes to cache then shares so the user can export / “Save to Files”.

### Update plugins

| Plugin key | Registration | Runtime |
|------------|--------------|---------|
| `pwa-update` | `adaptfully.register('update', adaptfully.update.Pwa())` | Service-worker update check / apply for PWA shells |
| `noop-update` | `adaptfully.register('update', adaptfully.update.Noop())` | Always `unsupported` (Electron / shells without in-app updates yet) |

Shared contract:

```js
const update = adaptfully.get('update');

update.on('status', (status) => {
  // status.state: unsupported | idle | checking | downloading | ready | error
  // status.progress?: 0..1
  // status.error?: string
});

await update.check();
if (update.getStatus().state === 'ready') {
  await update.applyAndReload(); // posts SKIP_WAITING, reloads on controllerchange
}

// Opt-in periodic check (default off — existing PWAs that only call Pwa() are unchanged).
update.startPeriodicCheck(15 * 60 * 1000);
// or at registration time:
// adaptfully.register('update', adaptfully.update.Pwa({ checkIntervalMs: 900_000 }));
```

**PWA service workers** must honor `postMessage({ type: 'SKIP_WAITING' })` by calling `self.skipWaiting()` (then typically `clients.claim()`). Wrapfully’s `worker.js` template does this. Optional download progress can be sent to the page as `{ type: 'ADAPTFULLY_UPDATE_PROGRESS', progress: 0..1 }`.

Periodic checks skip hidden tabs and do not auto-reload; games should drive Update / Reload UI from `status` events.

Games should call `adaptfully.has('update')` before `get` during rollout if older builds may omit the registration. Prefer `pwa-update` on web/PWA platforms and `noop-update` elsewhere until an Electron updater is wired.

Use plugin keys in `config.platforms.<platform>.registrations`. Custom deploy scripts use a path relative to the deploy folder instead:

```json
{
  "config": {
    "platforms": {
      "steam": {
        "packager": "electron",
        "steamId": 1234567,
        "registrations": {
          "storage": "localStorage",
          "auth": "steam-auth",
          "capture": "electron-capture",
          "files": "electron-files"
        }
      },
      "ios": {
        "packager": "capacitor",
        "registrations": {
          "storage": "localStorage",
          "auth": "social-auth",
          "capture": "webview-capture",
          "files": "capacitor-files"
        }
      },
      "web": {
        "registrations": {
          "storage": "localStorage",
          "auth": "google-auth",
          "capture": "noop-capture",
          "files": "web-files"
        }
      },
      "dev": {
        "registrations": {
          "storage": "localStorage",
          "auth": "dev-auth"
        }
      }
    }
  }
}
```

Standard plugin keys load bundled Adaptfully runtime scripts and emit an inline `adaptfully.register()` call. Path values add a `<script src="...">` tag — the script is expected to call `adaptfully.register()` itself (for example a bridge that wires `storage` and `config`). Use a leading `/` for site-root URLs; omit it for paths relative to each HTML page (required when the game is hosted in a subdirectory).

Wrapfully builders (`steam`, `win`, `mac`, `android`, etc.) map to platform keys via defaults (`win` → `steam`) or an explicit `builders` array on the platform config.

Each platform entry may set a **`packager`** (`web`, `electron`, or `capacitor`). Defaults to **`web`** — copy deploy and inject HTML only. Packagers are implemented as classes (`WebPackager`, `ElectronPackager`, `CapacitorPackager`) that handle prebuild output for their target platforms.

| Packager | Prebuild adds |
|----------|---------------|
| `web` | `game-config.js` for **web / uwp / pwa** platform prebuilds (version + platform for analytics) |
| `electron` | `main.js` (Electron shell); `preload.js` when **`steam-auth`**, **`electron-capture`**, **`electron-files`**, and/or **`epic-auth`** is registered |
| `capacitor` | `game-config.js`, Capacitor CSP/viewport; `social-login-config.js` when **`social-auth`** is registered |

Android/iOS Wrapfully builds use the **`capacitor`** builder family. Cordova/PhoneGap is no longer supported.

**`steam-auth` requires `packager: "electron"`** and `platforms.<name>.steamId` (Steamworks app ID for the client preload). Steam **upload** app IDs live separately in each Steam deployment’s `manifest.json` — see [docs/credentials/steam.md](docs/credentials/steam.md).

**`social-auth` requires `packager: "capacitor"`** and `platforms.<name>.socialLogin` (Capgo provider client IDs). Wrapfully installs `@capgo/capacitor-social-login` when building.

Google client IDs are **not** interchangeable across plugins:

| Surface | Config | Notes |
|---------|--------|--------|
| Browser GIS (`google-auth`) | `config.googleClientId` (via your config registration / bridge) | OAuth **Web** client whose authorized JavaScript origins include the site origin |
| Capacitor Capgo (`social-auth`) | `platforms.<name>.socialLogin.google.webClientId` | Server / web client id for native Google Sign-In — do **not** put this in `googleClientId` |

```json
{
  "config": {
    "platforms": {
      "web": {
        "packager": "web",
        "registrations": { "auth": "google-auth" }
      },
      "steam": {
        "packager": "electron",
        "steamId": 1234567,
        "registrations": { "auth": "steam-auth" }
      },
      "android": {
        "packager": "capacitor",
        "registrations": { "auth": "social-auth", "storage": "localStorage" },
        "socialLogin": {
          "providers": { "google": true, "apple": true },
          "google": {
            "webClientId": "….apps.googleusercontent.com",
            "iOSClientId": "….apps.googleusercontent.com"
          },
          "apple": {
            "clientId": "com.example.service"
          }
        }
      }
    }
  }
}
```

#### Google auth (`google-auth`)

Browser-only plugin using [Google Identity Services](https://developers.google.com/identity/oauth2/web/guides/overview) (`accounts.google.com/gsi/client`). Requires `config.googleClientId` — there is no built-in default. GIS authorized origins are **per OAuth client**; reusing `socialLogin.google.webClientId` here is a common failure mode when mobile and web need different clients.

Optional config keys:

| Key | Default | Purpose |
|-----|---------|---------|
| `googleClientId` | *(required)* | Browser GIS OAuth client id |
| `googleTokenKey` | `adaptfully_google_token` | Storage key for the GIS access token |
| `googleTokenStorage` | `localStorage` | `localStorage` (survives browser restart) or `sessionStorage` (tab-only) |
| `googleScopes` | `openid email profile` | OAuth scopes |
| `autoLoginStorageKey` | `lastLoggedIn` | Storage key written with the user id on login |

#### Steam auth (`steam-auth`)

When `steam-auth` is registered on an **`electron`** platform, Adaptfully prebuild writes:

- **`main.js`** — Electron shell with Steam overlay enabled and a preload script wired in
- **`preload.js`** — initializes [steamworks.js](https://github.com/ceifa/steamworks.js) with `platforms.<name>.steamId` and exposes `window.__ADAPTFULLY_STEAMWORKS__`

The renderer `steam-auth` plugin reads the Steam ID from that bridge. When Steam is available, `autoLogin()` succeeds immediately with `{ id: steamId64, email: '' }`. `supportsLogout()` is `false` and `requiresEmail()` is `false` — games should not offer Sign out, and should treat id-only identity as complete. Optional config keys:

| Key | Default | Purpose |
|-----|---------|---------|
| `autoLoginStorageKey` | `lastLoggedIn` | Storage key written with the Steam ID on login |
| `steamReadyTimeoutMs` | `10000` | Max wait when a bridge exists but identity is not yet ready |

#### Epic auth (`epic-auth`)

When `epic-auth` is registered on an **`electron`** platform, Adaptfully prebuild writes:

- **`main.js`** — Electron shell with `sandbox: false` and `eos-bridge.cjs` installed (EOS product, sandbox, deployment, and client ids)
- **`eos-bridge.cjs`** — main-process bridge. Production reads Epic Games Launcher args (`-epicuserid=`, `-AUTH_TYPE=exchangecode`, `-AUTH_PASSWORD=`). `epic-dev` uses Dev Auth (`127.0.0.1:6300`) when a staged EOS login helper is present, otherwise `EOS_DEV_ACCOUNT_ID` or `userData/eos-dev-identity.json`
- **`preload.js`** — exposes `window.__ADAPTFULLY_EOS__`

The renderer plugin `autoLogin()` resolves `{ id, email: '' }`. `supportsLogout()` is `false` and `requiresEmail()` is `false`. Required platform fields: `eosProductId`, `eosSandboxId`, `eosDeploymentId`, `eosClientId`. Those are EOS SDK ids, not the BPT client secret in `epic.json`.

`epic` / `epic-dev` default builders are `win`+`mac` and `win-dev`+`mac-dev` (no Linux). Set `eos: true` so Wrapfully stages the EOS redistributable. `win` / `mac` builder names still map to the Steam platform; use the `epic` platform key for Epic.

| Key | Default | Purpose |
|-----|---------|---------|
| `autoLoginStorageKey` | `lastLoggedIn` | Storage key written with the Epic account id on login |
| `eosReadyTimeoutMs` | `10000` | Max wait when a bridge exists but identity is not yet ready |

#### Social auth (`social-auth`)

When `social-auth` is registered on a **`capacitor`** platform, Adaptfully prebuild writes **`social-login-config.js`** (`window.__ADAPTFULLY_SOCIAL_LOGIN__`) from `platforms.<name>.socialLogin`. Wrapfully installs [`@capgo/capacitor-social-login`](https://github.com/Cap-go/capacitor-social-login) and syncs it into the native project (same role as `steamworks.js` for Electron).

The runtime plugin calls Capgo `SocialLogin.initialize` / `login` / `logout` / `isLoggedIn`. Default provider is `google` on Android and `apple` on iOS when both are enabled (override with `socialLogin.defaultProvider`).

**Apple-only iOS** (`providers.google: false`, `providers.apple: true`) is supported — Google `webClientId` is not required. On iOS, if `apple.clientId` is omitted, Adaptfully defaults it to the platform `packageName` (Capgo uses this as a plugin label on native iOS, not an Apple Services ID). On Android, Apple Sign-In still requires `apple.clientId`. At runtime, an empty Apple `clientId` also falls back to `window.gameConfig.packageName`.

Google Sign-In on Capacitor reads **`socialLogin.google.webClientId` only** (via `social-login-config.js`). It does not fall back to `config.googleClientId`.

Optional config keys:

| Key | Default | Purpose |
|-----|---------|---------|
| `autoLoginStorageKey` | `lastLoggedIn` | Storage key written with the user id on login |
| `socialReadyTimeoutMs` | `10000` | Max wait for the Capgo plugin bridge |

### Node API

```javascript
import {
    prebuildPlatform,
    createPackagerForPlatform,
    resolveHtmlInjections,
    runAdaptfullyStage,
    buildAdaptfullyInjection,
    injectAdaptfullyRegistrations,
    adaptfullyInjectionForPlatform,
    resolveRegistrationAssets,
    resolvePlatformKey,
    resolveBuilderForPlatform,
    getRuntimeDir,
    resolveRuntimeScript,
    STANDARD_PLUGINS,
} from '@makefully/adaptfully';
```

- **`prebuildPlatform(deployFolder, platformKey, pkg)`** — copy `deploy/` to `output/<platform>-prebuild/` and inject registrations into `config.htmlInjections` (default: `index.html`).
- **`createPackagerForPlatform(platformKey, pkg, { platforms, log })`** — get a packager instance for custom prebuild or future build/deploy integration. The instance exposes `usesPlugin('steam-auth')`, `collectUsedPlugins()`, and `prebuild(dest, htmlPaths)`.
- **`resolveRegistrationAssets(registrations)`** — resolve runtime script paths, inline registration JS, and external script tags for a registration map (useful for Vite dev servers).
- **`runAdaptfullyStage('prebuild' | 'build' | 'deploy', platformKey, options)`** — run a pipeline stage programmatically.
- **`platform.autoLogin(callback)`** — restore a prior session without UI when the auth plugin supports it (Google uses `lastLoggedIn` in storage and a cached OAuth token).
- **`platform.supportsAutoLogin()`** — whether the active auth plugin can attempt automatic sign-in.
- **`platform.logout(callback)`** — clear / revoke the platform session when supported.
- **`platform.supportsLogout()`** — whether logout is a durable user-facing action. Steam returns `false` (identity is bound to the Steam client); Google, social, and dev return `true`. Prefer this over checking `auth.name` when showing Sign out UI.
- **`platform.requiresEmail()`** — whether `getUser()` must include email for a complete session. Steam returns `false` (SteamID64 alone); Google, social, and dev return `true`. Prefer this over checking `auth.name` for session sync and account-link routing.

---

## Wrapfully deploy

After prebuild, the build and deploy stages zip `output/<platform>-prebuild/` and POST it to a Wrapfully build server. Artifacts are saved to `./output/<platform>/`.

## Quick start

1. Build your web app into a neutral deploy folder (default: `./deploy/`, must include `index.html` with adaptfully markers).
2. Add `config.platforms` and other settings to `package.json` (see [Configuration](#configuration)).
3. Add icons and any signing credentials under `./assets/meta/`.
4. Prebuild for your target platform, then build or deploy:

```bash
npx adaptfully prebuild web
npx adaptfully deploy steam http://build.example.com:9633/
```

For web-only hosting (no Wrapfully), stop after prebuild and upload `output/web-prebuild/` yourself.

## Usage

### Adaptfully CLI

Run from your project root:

```bash
npx adaptfully <prebuild|build|deploy|release> <platform> [server] [mode]
npx adaptfully steam-publish [--username U] [--password P] [--deployment steam] [--output path]
npx adaptfully google-publish [--from service-account.json] [--deployment android] [--output path]
npx adaptfully apple-publish [--deployment ios] [--category C] [--identity I] [--username U] [--password P]
```

| Stage | Description |
|-------|-------------|
| `prebuild` | Copy `deploy/` → `output/<platform>-prebuild/` with registrations injected into `config.htmlInjections` |
| `build` | Prebuild, then POST to Wrapfully (no platform release) |
| `deploy` | Prebuild, POST to Wrapfully, then release when credentials are present |

| Argument | Default | Description |
|----------|---------|-------------|
| `platform` | — | Platform key from `config.platforms` (`web`, `steam`, etc.) |
| `server` | see below | Wrapfully server base URL (`build` and `deploy` only) |
| `mode` | `extract` | `extract` unpacks the response zip into `./output/<platform>/`; any other value saves `./output/<platform>/{name}-{version}-{builder}.zip` |

Examples:

```bash
# Prebuild for web (upload output/web-prebuild/ via FTP, S3, etc.)
npx adaptfully prebuild web

# Build for Steam via Wrapfully
npx adaptfully build steam http://build.example.com:9633/

# Full Steam deploy (build + upload when steam.json credentials are present)
npx adaptfully deploy steam http://build.example.com:9633/
```

Add scripts to your project's `package.json`:

```json
{
  "scripts": {
    "web:prebuild": "adaptfully prebuild web",
    "steam:deploy": "adaptfully deploy steam"
  }
}
```

### wrapfully-deploy (legacy alias)

```bash
npx wrapfully-deploy [builder] [server] [mode]
```

Accepts Wrapfully builder names (`steam`, `win`, `mac`, `android`, `web`, `pwa`, etc.) instead of platform keys. Maps to the matching `config.platforms` entry (defaults: `win` → `steam`, `web` → `web`). Deprecated alias `webapp` still maps to platform `web` with a warning.

### Server address

The server URL is resolved in this order:

1. CLI argument
2. `WRAPFULLY_SERVER` environment variable
3. `server` field in `wrapfully.json`
4. `http://localhost:9633/`

Keep server addresses and credentials out of version control — use environment variables or a gitignored `wrapfully.json`.

## What gets sent

The client POSTs a zip stream built from `output/<platform>-prebuild/` to:

```
{server}{builder}/{name}-{version}
```

For example, a project named `mygame` at version `1.2.0` with builder `android`:

```
http://build.example.com:9633/android/mygame-1.2.0
```

The server extracts the zip, reads the embedded `package.json`, runs the build for that platform, and streams a zip of artifacts back to the client.

### Zip contents

| Archive path | Source on disk | Purpose |
|--------------|----------------|---------|
| `deploy/` | prebuilt `output/<platform>-prebuild/` | Built web app with Adaptfully registrations injected |
| `deploy/index.html` | prebuilt entry point | Platform-specific HTML |
| `meta/` | `./assets/meta/` (if present) | Icons, signing keys, and publish credentials |
| `package.json` | project root | Merged `package.json` + `wrapfully.json` config |

### Project layout

```
mygame/
├── package.json          # npm metadata + config.platforms (see below)
├── wrapfully.json        # optional — merged into config
├── deploy/               # neutral build output (default deployFolder)
│   └── index.html
├── output/
│   ├── web-prebuild/     # after adaptfully prebuild web
│   ├── steam-prebuild/   # after adaptfully prebuild steam
│   ├── web/              # after adaptfully build/release web
│   └── steam/            # after adaptfully build/release steam
└── assets/
    └── meta/                    # shared files packaged as meta/ in the zip
        ├── icon-foreground.png
        ├── icon-background.png
        └── deployments/         # one folder per deployment target (creds)
            ├── web-testing/
            │   └── sftp.json
            ├── web-prod/
            │   └── sftp.json
            ├── web-s3-prod/
            │   ├── manifest.json   # { "type": "s3" }
            │   └── s3.json
            ├── web-showfully/
            │   ├── manifest.json   # { "type": "showfully" }
            │   └── showfully.json
            └── steam/           # default deployment for the `steam` platform
                └── steam.json
```

The selected deployment's folder is shipped as `meta/publish/` in the zip, so per-platform credential file names (`build.json`, `sftp.json`, `s3.json`, `showfully.json`, `steam.json`, `epic.json`, `apple.json`, `google.json`, `ms.json`, `android/`, `ms/`) live inside `assets/meta/deployments/<key>/`.

Icons (`icon-foreground.png`, `icon-background.png`) are required for mobile, desktop, and Steam builds. If either file is missing from `assets/meta/`, Adaptfully **warns** and ships packaged placeholder icons for that build so Wrapfully can still run.

### Icons

Place two layered PNG files in `./assets/meta/` (packaged as `meta/` in the zip):

| File | Purpose |
|------|---------|
| `icon-foreground.png` | Foreground layer (typically the character or subject) |
| `icon-background.png` | Background layer (typically the scene or environment) |
| `promo-horizontal.png` | Optional landscape Open Graph / share image (recommended **1200×630**). Also used for landscape Apple startup images when present. |
| `twitter-card.png` (or `.jpg`) | Optional still for X/Twitter **player** cards when `config.twitterCard` is `"player"` (recommended square matching `twitterPlayer` size, e.g. **480×480**). |

The build server composites the foreground over the background, applies a binding/logo overlay, and generates the icon sizes each platform needs.

**Recommended format:** 1536×1536 pixel square PNGs for both icon layers. Images with other dimensions are scaled to 1536×1536 automatically, but matching the target size produces the sharpest results.

Missing icons do not fail the Adaptfully client: check the `WARNING missing layered icon(s)` log line and replace the placeholders before a store release.

## Configuration

Build settings are read from `package.json`. The client merges any `wrapfully.json` fields into `package.json`'s `config` object before sending.

### `package.json`

Standard npm fields (`name`, `version`, `description`) are used directly. Add a `config` block:

```json
{
  "name": "mygame",
  "version": "1.2.0",
  "description": "My game",
  "config": {
    "title": "My Game",
    "packageName": "com.example.mygame",
    "publisherDisplayName": "Example Games",
    "publisherFullName": "Example Games LLC",
    "publisherWebsite": "https://example.com",
    "publisherEmailAddress": "hello@example.com",
    "scope": "https://example.com/",
    "themeColor": "#1a1a2e",
    "twitterId": "@examplegames",
    "deployFolder": "deploy",
    "platforms": {
      "web": {
        "registrations": {
          "auth": "google-auth",
          "storage": "javascript/adaptfully-bridge.js"
        }
      },
      "steam": {
        "packager": "electron",
        "steamId": 1234567,
        "registrations": {
          "auth": "steam-auth",
          "storage": "javascript/adaptfully-bridge.js"
        }
      }
    },
  }
}
```

| Field | Used by | Description |
|-------|---------|-------------|
| `title` | All | Display name shown in stores and app shells |
| `packageName` | Capacitor, Electron, UWP, Play upload | Reverse-DNS identifier (`com.company.game`) |
| `publisherDisplayName` | Electron, web | Short publisher name |
| `publisherFullName` | Electron | Legal entity name for copyright |
| `publisherWebsite` | Web | Company URL |
| `publisherEmailAddress` | Optional | Contact email |
| `scope` | Web/PWA | Base URL scope for the web app |
| `themeColor` | Capacitor, Electron, UWP, web | Loading screen / theme color |
| `twitterId` | Web/PWA | X/Twitter `@handle` for meta tags (`twitter:site`; **required** when `twitterCard` is `"player"`) |
| `twitterCard` | Web/PWA | Optional `"player"` for X player cards; default is summary large image |
| `twitterPlayer` | Web/PWA | Optional `{ url?, width?, height?, image? }` for player cards (defaults: `og:url`, 480×480, `meta/twitter-card.*` or promo) |
| `deployFolder` | Client | Neutral deploy directory staged before prebuild (default: `deploy`) |
| `htmlInjections` | Prebuild | Deploy-relative HTML paths to inject (default: `["index.html"]`) |
| `outputFolder` | Client | Prebuild output root (default: `output`) |
| `platforms` | Prebuild | Per-platform registration maps (see [Adaptfully runtime](#adaptfully-runtime)) |
| `platforms.<name>.builder` | Build/deploy | Override Wrapfully builder for a platform (default: match platform key; `web` → `web`. Use `pwa` for installable/offline. Deprecated: `webapp` → warns and maps to `web`) |
| `platforms.<name>.builders` | wrapfully-deploy | Map additional Wrapfully builder names to a platform |
| `platforms.<name>.packager` | Prebuild | `web` (default), `electron`, or `capacitor` — selects the packager class that adds platform-specific files during prebuild |
| `platforms.<name>.steamId` | Electron + steam-auth | Steamworks app ID baked into `preload.js` (client). Upload app IDs belong in the Steam deployment `manifest.json` |
| `platforms.<name>.eos` | Electron + Epic | When true, Wrapfully stages the EOS redistributable. Also implied for platform keys `epic` / `epic-dev` |
| `platforms.<name>.eosProductId` | Electron + epic-auth | EOS product id baked into `eos-bridge.cjs` |
| `platforms.<name>.eosSandboxId` | Electron + epic-auth | EOS sandbox id |
| `platforms.<name>.eosDeploymentId` | Electron + epic-auth | EOS deployment id |
| `platforms.<name>.eosClientId` | Electron + epic-auth | EOS SDK client id (not the BPT client id) |
| `platforms.<name>.socialLogin` | Capacitor + social-auth | Capgo provider config (`providers`, `google.webClientId`, `apple.clientId`, optional `defaultProvider`) |
| `platforms.<name>.carGames` | Capacitor + car-host | `true` (Android Auto + AAOS) or `{ androidAuto?, automotive? }` — Wrapfully patches parked-game Android requisites |
| `platforms.<name>.fileAssociations` | Electron | electron-builder file association objects (`ext`, `name`, `description`, `role`, optional `icon` under `meta/`, `mimeType`) |
| `platforms.<name>.electronPackaging` | Electron | **Deprecated** (removed in Adaptfully v6 / Wrapfully v4). Prefer packed builder tokens (`exe`/`nsis`/`msi`/`dmg`/`tar.gz`). `"installer"` still rewrites `win`→`exe`, `mac`→`dmg`, `linux`→`tar.gz` with a warning |
| `platforms.<name>.<configField>` | Build/deploy | Overrides the matching top-level `config.*` default for that platform only (e.g. `platforms.android.packageName`, `platforms.ios.title`). Does not apply to control fields: `packager`, `registrations`, `builder`, `builders`, `deployments`, `steamId`, `socialLogin`, `steamworks`, `eos`, `eosProductId`, `eosSandboxId`, `eosDeploymentId`, `eosClientId`, `carGames`, `webviewCapture`, `filePicker`, `electronPackaging`, `fileAssociations` |

Top-level `config.*` values are **defaults**. Any non-control field on `config.platforms.<name>` overrides the default when that platform is built or deployed. Example:

```json
"config": {
  "packageName": "com.example.game",
  "title": "My Game",
  "platforms": {
    "android": {
      "packager": "capacitor",
      "packageName": "com.example.game.android"
    },
    "android-dev": {
      "packager": "capacitor",
      "packageName": "com.example.game.dev"
    }
  }
}
```


### `wrapfully.json`

Optional. Fields are shallow-merged into `package.json`'s `config`:

```json
{
  "deployFolder": "dist",
  "server": "http://build.example.com:9633/",
  "title": "My Game",
  "packageName": "com.example.mygame"
}
```

Use this to set the server address or override config per environment without editing `package.json`.

## Builders

Each builder name becomes a path segment on the server. Some builds require a specific host OS on the server side; composite builders fan out to multiple platforms automatically.

| Builder | Output |
|---------|--------|
| `android` | Release Android (.aab) |
| `android-dev` | Debug Android (.apk) |
| `ios` | Release iOS (.ipa) |
| `ios-dev` | Debug iOS (.ipa) |
| `ios-sim` | iOS Simulator (.app) |
| `mac` | Unpacked Mac `.app` tree |
| `mac-dev` | Debug Mac `.app` tree with DevTools |
| `win` | Unpacked Windows Electron dir |
| `win-dev` | Debug Windows unpacked dir with DevTools |
| `linux` | Unpacked Linux Electron dir |
| `linux-dev` | Debug Linux unpacked dir with DevTools |
| `exe` / `portable` | Portable Windows `.exe` |
| `nsis` | NSIS Windows setup `.exe` (registers file associations) |
| `msi` | Windows `.msi` (requires WiX on the Windows Wrapfully host) |
| `dmg` | Mac `.dmg` |
| `tar.gz` | Linux `.tar.gz` archive |
| `AppImage` | Linux `.AppImage` (Linux builder host only; Darwin peers should use `tar.gz`) |
| `uwp` | Universal Windows Package |
| `web` | Static web site under `artifacts/web/` (icons/OG; no service worker; SFTP/S3/Showfully deploy) |
| `pwa` | Installable offline web app under `artifacts/pwa/` (service worker + shell meta) |
| `webapp` | **Deprecated** alias of `web` (warns; removed in Adaptfully v6) |
| `steam` | Windows + Mac + Linux unpacked trees, uploads to Steam |
| `steam-dev` | Debug Windows + Mac + Linux unpacked trees, no Steam upload |

For direct-download desktop builds, list packed tokens in `builder` (e.g. `["nsis","dmg","tar.gz"]`). Multiple Windows formats can be combined (`exe`/`nsis`/`msi`); Wrapfully fans out by OS once. Steam/Epic keep `["win","mac","linux"]` unpacked.

For a single platform, pass the specific builder name.

### Platform package requirements

**First-time setup:** see [docs/credentials/](docs/credentials/README.md) for iOS, Android, and Steam walkthroughs (CLI helpers + full manual steps).

Signing keys, provisioning profiles, and store credentials go in the deployment folder `./assets/meta/deployments/<deployment>/` on disk (the selected deployment is sent as `meta/publish/` in the zip). The examples below use `<deployment>` as a placeholder for the target key (e.g. `steam`, `web-prod`). **These files contain secrets** — add them to `.gitignore` and never commit them to a public repository. (Projects that have not adopted the `deployments/` layout may still place these under the legacy `./assets/meta/publish/`.)

#### Android (`android`, `android-dev`)

First-time setup: [docs/credentials/android.md](docs/credentials/android.md) (`android-keystore`, `google-publish`).

Place keystore files in `assets/meta/deployments/<deployment>/android/`. Include `assets/meta/deployments/<deployment>/build.json`:

```json
{
  "android": {
    "debug": {
      "keystore": "./android/debug.keystore",
      "packageType": "apk",
      "storePassword": "android",
      "alias": "androiddebugkey",
      "password": "android",
      "keystoreType": ""
    },
    "release": {
      "keystore": "./android/release.keystore",
      "packageType": "bundle",
      "storePassword": "(your store password)",
      "alias": "(your alias)",
      "password": "(your password)",
      "keystoreType": ""
    }
  }
}
```

To deploy to Google Play, also include `assets/meta/deployments/<deployment>/google.json`. The easiest path is:

```bash
npx adaptfully google-publish --from ./path/to/play-service-account.json
# defaults to assets/meta/deployments/android/google.json (+ manifest type "google")
```

The file looks like:

```json
{
  "type": "service_account",
  "project_id": "(your project id)",
  "private_key_id": "(your private key id)",
  "private_key": "(your private key)",
  "client_email": "(your service account email)",
  "client_id": "(your client id)",
  "auth_uri": "https://accounts.google.com/o/oauth2/auth",
  "token_uri": "https://oauth2.googleapis.com/token",
  "auth_provider_x509_cert_url": "https://www.googleapis.com/oauth2/v1/certs",
  "client_x509_cert_url": "(your service account cert URL)"
}
```

#### Apple (`ios`, `ios-dev`, `ios-sim`, `mac`)

First-time setup: [docs/credentials/ios.md](docs/credentials/ios.md) (`apple-signing`, `apple-publish`).

**Capacitor iOS** signing is file-based under the deployment folder:

```
assets/meta/deployments/<deployment>/
  apple.json
  apple/distribution.p12              # release
  apple/app-store.mobileprovision     # release
  apple/development.p12               # ios-dev device
  apple/development.mobileprovision   # ios-dev device
  build.json                          # optional: { "apple": { "p12Password": "..." } }
```

`adaptfully build` (zip-only) still packages this deployment folder for Capacitor so device debug builds can sign. Optional `build.json` may set `apple.p12Password` for the `.p12` passphrase (defaults to empty when omitted). Team ID and profile UUID are read from the `.mobileprovision`. Enable **Sign in with Apple** on the App ID when using Capgo Apple auth.

To deploy to the App Store, include `assets/meta/deployments/<deployment>/apple.json`. The easiest path is:

```bash
npx adaptfully apple-publish
# defaults to assets/meta/deployments/ios/apple.json (+ manifest type "apple")
```

The file looks like:

```json
{
  "category": "public.app-category.games",
  "identity": "(your team id)",
  "username": "(Apple ID email)",
  "password": "(app-specific password)"
}
```

iOS IPA upload uses `username` + `password` via `xcrun altool --upload-app`. `category` / `identity` matter more for macOS Electron signing/notarization.

#### Steam (`steam`, `steam-dev`)

First-time setup: [docs/credentials/steam.md](docs/credentials/steam.md) (`steam-publish`).

`steam-dev` builds debug Electron binaries for Windows, Mac, and Linux without uploading to Steam. No `steam.json` credentials are required.

For release uploads, run **`adaptfully steam-publish`** once on your machine. It installs steamcmd if needed, logs you in interactively (enter a Steam Guard code if prompted), and writes `assets/meta/deployments/steam/steam.json`:

```json
{
  "username": "(your Steam build account)",
  "password": "(your password)",
  "configVdf": "(base64 login token from steamcmd)",
  "sentryFileName": "(only when Steam Guard is enabled)",
  "sentryFile": "(base64 ssfn file — only when Steam Guard is enabled)"
}
```

Accounts **without** Steam Guard only need `username`, `password`, and `configVdf`. Accounts **with** Steam Guard also include the `ssfn` sentry file so the Wrapfully server can log in without a live 2FA prompt.

Re-run `adaptfully steam-publish` if Steam invalidates the token (new machine, password change, or expired guard).

For Steamworks / `steam-auth` client builds, set `platforms.<name>.steamId`. For Steam **uploads**, set `steamId` on the deployment’s `manifest.json` ([docs/credentials/steam.md](docs/credentials/steam.md)). Those are independent: you can deploy without steam-auth, or use steam-auth without uploading.

Steam builds can run on either the Windows or Mac server. The server that receives the request builds its own platforms and requests the rest from the other server (Windows builds `win` and requests `mac`/`linux`; Mac builds `mac`/`linux` and requests `win`). Install the Steamworks SDK ContentBuilder on any server that will upload to Steam.

When builds relay between servers, `meta/publish/` credentials travel in the zip with the game payload.

#### Epic Games Store (`epic`, `epic-dev`)

First-time setup: [docs/credentials/epic.md](docs/credentials/epic.md) (`epic-publish`).

`epic-dev` builds debug Electron binaries for Windows and Mac without uploading. No `epic.json` is required. `epic` builds those two release targets and uploads each with BuildPatchTool. There is no Linux Epic target. `win` / `mac` still route to Steam; Epic uses the `epic` platform key.

For release uploads, run **`adaptfully epic-publish`** once. It writes `assets/meta/deployments/epic/epic.json`:

```json
{
  "clientId": "(BPT Client ID — not the EOS SDK client id)",
  "clientSecret": "(BPT Client Secret)"
}
```

And a tracked `manifest.json` (fill any ids you did not pass as flags):

```json
{
  "type": "epic",
  "organizationId": "(Epic organization id)",
  "productId": "(Epic product id)",
  "artifactId": "(Epic artifact id)"
}
```

One artifact id covers Windows and Mac. Wrapfully uploads them as `{version}-win` and `{version}-mac`. Mac builds keep Apple signing/notarization when `apple.json` is present (unlike Steamworks). Install BuildPatchTool under `./BuildPatchTool/` on the Wrapfully host. Optional EOS redistributables go in `./EOS/SDK/` or `meta/eos/`.

#### Electron (`win`, `win-dev`, `mac`, `mac-dev`, `linux`, `linux-dev`, `steam`, `steam-dev`)

`-dev` builders produce debug Electron apps with DevTools enabled and the application menu visible. Dev builds skip code signing, notarization, and Steam upload. No publish credentials are required for dev builds.

Release `win` builds can be signed with `assets/meta/deployments/<deployment>/ms.json` (see Windows below). Release `mac` builds can use `assets/meta/deployments/<deployment>/apple.json` for signing and notarization (see Apple above).

#### Web (`web` / `pwa`)

`adaptfully deploy web` prebuilds and POSTs to the Wrapfully **`web`** builder (static site: relative `meta/` icons/OG, no service worker). Opt into installability with `"builder": "pwa"`. Requires **Wrapfully ≥ 4.0**. Each web deployment folder under `assets/meta/deployments/<key>/` is zipped for Wrapfully. Set `manifest.json` `"type"` to `sftp`, `s3`, or `showfully` (or rely on the credential filename). The inner settings key is **`web`**. Deprecated `webapp` builder/settings keys still work in 5.x: Adaptfully warns and rewrites them to `web` before calling Wrapfully.

**SFTP** — `sftp.json`:

```json
{
  "web": {
    "host": "(your sftp host)",
    "port": 22,
    "username": "(your username)",
    "password": "(your password)",
    "path": "/home/user/example.com.incoming",
    "uploadMode": "direct",
    "cleanRemote": false
  }
}
```

`path` is the remote site root or a longer subfolder path.

| Field | Description |
|-------|-------------|
| `uploadMode` | `direct` (default) uploads into `path`; `versioned` publishes to `path/<gameId>/` and symlinks `path/<package-name>` → that version folder |
| `cleanRemote` | When `true` (`direct` only): atomic replace — upload to `[path]-temp`, delete live `path`, rename temp → `path`. Ignored for `versioned` |

**AWS S3** — `s3.json` + `manifest.json` `{ "type": "s3" }`:

```json
{
  "web": {
    "region": "us-east-1",
    "bucket": "my-games-cdn",
    "prefix": "",
    "uploadMode": "direct",
    "cleanRemote": false,
    "accessKeyId": "(iam access key)",
    "secretAccessKey": "(iam secret)"
  }
}
```

| Field | Description |
|-------|-------------|
| `prefix` | Key prefix (`""` = bucket root; `"games/mygame"` = subfolder) |
| `uploadMode` | `direct` only today (`versioned` is not supported for S3) |
| `cleanRemote` | When `true`: atomic swap via `prefix-temp`. Refuses empty `prefix` unless `allowBucketRootWipe: true` |
| `allowBucketRootWipe` | Required to delete/swap at bucket root |

**Showfully folder** — `showfully.json` + `manifest.json` `{ "type": "showfully" }`:

```json
{
  "web": {
    "server": "https://make.makefullystudios.com/",
    "folder": "MyGame",
    "path": "",
    "accessToken": "sfpat_…"
  }
}
```

| Field | Description |
|-------|-------------|
| `folder` | Top-level Showfully folder name |
| `path` | `""` = folder root; `"web"` (or nested) = zip entries prefixed under that subfolder |
| `accessToken` | Showfully PAT with permission to write that folder (Wrapfully workers cannot reuse the Yap submit PAT) |

#### Windows (`win`, `win-dev`, `uwp`)

To sign the app, place your certificate at `assets/meta/deployments/<deployment>/ms/packcert.pfx` and include `assets/meta/deployments/<deployment>/ms.json`:

```json
{
  "publisherName": "CN=(your publisher id)",
  "certificateFile": "./ms/packcert.pfx",
  "password": "(your password)"
}
```

## Response

The server responds with a zip stream containing build artifacts (`.apk`, `.aab`, `.ipa`, unpacked Electron trees, or packed Electron installers from `exe`/`nsis`/`msi`/`dmg`/`tar.gz` builder tokens, etc.) and optional status files. By default the client extracts this into `./output/<platform>/`. Use a non-`extract` mode value to save the raw response zip instead.

Every build also includes `wrapfully-status.json` with structured `success`, `warn`, and `error` events. The client prints these after extraction and exits with code 1 if any errors were reported, so build failures do not crash the server silently.

## License

MIT
