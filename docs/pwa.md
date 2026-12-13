# artefact on the home screen (PWA)

> Status: proposal (13 December 2026), derived from [brief.md](brief.md) (point 8) and [sdk.md](sdk.md). Platform behaviour changes with browser releases: every statement about iOS, Android or a browser carries a confidence mark, and **UNVERIFIED** ones must be tested on real devices before they shape the build.

The PWA is artefact's mobile app (brief, "will not do": no native app). This document says what can be installed, how the instance generates the manifest and icons, what the service worker caches and what it leaves to the runtime, how sign-in survives installation, and what iOS does not allow.

In this document, "version" means the app's live file set as of a change (its head change id). There are no published versions or preview hosts ([DEC-0013](decisions/DEC-0013-change-history-not-versions.md)); "a new version goes live" means "the files change".

Confidence marks: **[sure]** documented by the vendor or long-standing behaviour; **[likely]** widely reported, not re-checked for this document; **UNVERIFIED** to test before relying on it.

## Contents

1. [What is installable](#1-what-is-installable)
2. [Tags the instance adds to a page](#2-tags-the-instance-adds-to-a-page)
3. [The manifest](#3-the-manifest)
4. [Icons](#4-icons)
5. [Service worker](#5-service-worker)
6. [iOS and iPadOS](#6-ios-and-ipados)
7. [Android and desktop](#7-android-and-desktop)
8. [Sign-in in installed apps](#8-sign-in-in-installed-apps)
9. [The hub as a PWA](#9-the-hub-as-a-pwa)
10. [Test matrix](#10-test-matrix)
11. [Open questions](#11-open-questions)

---

## 1. What is installable

| Origin                         | Installable | Why                                                                                     |
| ------------------------------ | ----------- | --------------------------------------------------------------------------------------- |
| `https://example.com/` (hub)   | yes         | The owner's home: spaces, artefacts, history, tokens, previews.                        |
| `https://<app>.example.com/`   | yes         | Each app is its own origin (sdk.md §2), so its own manifest, icon and service worker scope. Installing "Habits" puts a Habits icon on the home screen. |
| Trial mode (`/a/<app>/` on `workers.dev`) | hub only | Apps share one origin, so only one manifest scope makes sense. Apps open inside the hub. |

A manifest's identity and a service worker's scope are both bound to the origin [sure], which is the main reason apps get their own origin rather than a path.

Every artefact origin also sends `X-Robots-Tag: noindex`: an instance is private.

## 2. Tags the instance adds to a page

When it serves the entry HTML of a live version, the Worker adds to `<head>` (with `HTMLRewriter`), **only the tags the page does not already have**:

```html
<script src="/_artefact/runtime/1.0.3.js"></script>
<link rel="manifest" href="/_artefact/manifest.webmanifest?v=7" />
<link rel="apple-touch-icon" href="/_artefact/icons/7/apple-180.png" />
<link rel="icon" href="/_artefact/icons/7/favicon.svg" type="image/svg+xml" />
<meta name="theme-color" content="#0b0b0c" />
<meta name="apple-mobile-web-app-title" content="Habits" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
```

- A page that writes its own `<link rel="manifest">` keeps it and loses the generated one: that is the escape hatch, not the norm.
- `apple-mobile-web-app-capable` is the older Apple tag; recent iOS versions read `display` from the manifest [likely]. Both are sent until real devices show the old tag is useless.
- The page's own `<meta name="viewport">` should include `viewport-fit=cover` and its CSS use `env(safe-area-inset-*)`, or content sits under the status bar and home indicator in standalone mode [sure]. The runtime does not add the viewport tag: it changes layout.
- `black-translucent` draws the page under the status bar; the hub's dark theme wants it. Apps that set a light `theme_color` get `default` instead.

## 3. The manifest

Served at `/_artefact/manifest.webmanifest` on each app origin, generated per live version from `artefact.json` (`pwa` section, then `title`, `description`), cached with the version.

```json
{
  "id": "/",
  "name": "Habits",
  "short_name": "Habits",
  "description": "Daily habits and check-ins.",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "background_color": "#0b0b0c",
  "theme_color": "#0b0b0c",
  "lang": "en",
  "icons": [
    { "src": "/_artefact/icons/7/any-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/_artefact/icons/7/any-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/_artefact/icons/7/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ],
  "shortcuts": [{ "name": "Today", "url": "/#today" }]
}
```

| `artefact.json` `pwa` key | Manifest field        | Default                                    | Notes                                                                                     |
| ------------------------- | --------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------- |
| —                         | `id`                  | `"/"`                                      | Fixed: the identity of the installed app must not change across versions [sure for Chromium; iOS identity rules UNVERIFIED]. |
| `name`                    | `name`                | `title`                                    |                                                                                           |
| `short_name`              | `short_name`          | `name` cut at 12 characters                | Under the home-screen icon.                                                               |
| `description`             | `description`         | `description`                              |                                                                                           |
| `start_url`               | `start_url`           | `"/?source=pwa"`                           | Must be in scope. `source=pwa` lets the runtime set `artefact.app.standalone`, together with `matchMedia("(display-mode: standalone)")` and, on iOS, `navigator.standalone`. |
| —                         | `scope`               | `"/"`                                      | The whole app origin.                                                                     |
| `display`                 | `display`             | `"standalone"`                             | `fullscreen` and `minimal-ui` accepted; iOS treats values other than `standalone` inconsistently (UNVERIFIED per value). |
| `orientation`             | `orientation`         | absent                                     | Honoured by Android installed apps [likely]; iOS support UNVERIFIED.                     |
| `theme_color`             | `theme_color`         | `#0b0b0c`                                  | Also sent as `<meta name="theme-color">`.                                                |
| `background_color`        | `background_color`    | `theme_color`                              | Android splash background [sure].                                                         |
| `icon`                    | `icons`               | the instance's default icon                | §4.                                                                                       |
| `shortcuts`               | `shortcuts`           | absent                                     | Long-press menu on Android and desktop Chromium [sure]; not supported on iOS [likely].   |
| `lang`                    | `lang`                | the entry HTML's `lang`                    |                                                                                           |

The manifest is regenerated on every change that touches the `pwa` section or the icon. Installed apps pick up name and icon changes on their platform's schedule: Chromium on Android checks the manifest periodically and may ask the user to confirm an icon or name change [likely]; iOS keeps the name and icon chosen at install until the app is removed and added again [likely].

## 4. Icons

The app gives one source, `pwa.icon`: an SVG (preferred) or a PNG of at least 512 × 512, among its files. When the icon changes, the instance derives:

| File                      | Size      | Use                                                                                                     |
| ------------------------- | --------- | ------------------------------------------------------------------------------------------------------- |
| `any-192.png`             | 192       | Manifest, `purpose: any`. Chromium's install criteria ask for 192 and 512 [sure].                     |
| `any-512.png`             | 512       | Manifest, splash on Android.                                                                            |
| `maskable-512.png`        | 512       | Manifest, `purpose: maskable`: the source scaled into the central safe zone (a circle of 80 % of the size, so 10 % padding on each side) over `background_color` [sure: maskable icon spec]. |
| `apple-180.png`           | 180       | `apple-touch-icon`. Opaque, over `background_color`: iOS does not show transparency well on home-screen icons [likely]. iOS still requires PNG here, not SVG [likely]. |
| `favicon.svg`, `favicon-32.png` | 32  | Browser tab.                                                                                            |

Rasterizing an SVG needs a renderer. Proposal: **resvg compiled to WebAssembly**, run in the Worker when the icon changes, results stored in R2 by hash. To check before deciding: the WASM module's size against the Worker script size limit of the owner's plan (a few MB compressed on Free, more on Paid; verify the current figures), and CPU time per publish. Alternatives if it does not fit:

- the hub rasterizes in the owner's browser (canvas) when it shows a new version, and uploads the PNGs;
- the assistant provides the PNGs as files (`pwa.icons` with explicit sizes), which also lets a designer control every size.

Without any icon, the app gets the instance's default icon (a PNG shipped with the Worker). No text monogram in v1: drawing text needs a font and a renderer, the same problem as SVG.

## 5. Service worker

### 5.1 Who does what

The service worker makes the **shell** available offline. **Data** is not its job: the runtime keeps snapshots and queued writes in IndexedDB and syncs them over its WebSocket (sdk.md §5.7). Keeping the two apart means the service worker never caches an API response that could leak stale or another user's data, and the realtime cache keeps one owner.

| Request                                              | Strategy                                                                                                     |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Navigation (`index.html`, other HTML of the version) | **Network first**, 3-second timeout, then the cached copy of the live version's HTML.                       |
| The version's own files (JS, CSS, images, fonts)    | **Precached** at install from the version's file list; served cache first.                                  |
| `/_artefact/runtime/<x.y.z>.js`                      | Cache first: the URL is immutable.                                                                           |
| `/_artefact/manifest.webmanifest`, icons             | Precached with the version.                                                                                  |
| `/_blob/<id>` (assets)                               | Cache first, runtime cache capped at 100 MB, least recently used out: an asset id never changes content.    |
| `/_artefact/api/*`, auth, `/_artefact/ws`            | Never cached. (A WebSocket is not interceptable by a service worker anyway [sure].)                        |
| Cross-origin scripts and styles (CDN libraries)      | Stale-while-revalidate, only for hosts listed in `pwa.cache.hosts`; by default the hosts of `<script src>` and `<link rel=stylesheet>` found in the HTML when it is saved. |
| Anything else                                        | Network only.                                                                                                |

Cross-origin caching has a cost: a response fetched without CORS is opaque, the service worker cannot check its status, and Chromium counts each opaque response against the quota with a large padding [likely]. The `guide` therefore tells assistants to **vendor libraries into the app's files** (an ES module copied into the version) when the app must work offline; CDN imports stay fine for online-only apps.

### 5.2 One worker per app, generated

- Served at `/_artefact/sw.js` on the live origin only, generated by the Worker for the live version. Its body embeds the version number and the precache list (paths with SHA-256), so a new version changes its bytes and the browser installs it [sure: byte comparison drives updates].
- Registered by the runtime with scope `/`, after the page's first load, never on preview origins.
- An app cannot ship its own service worker in v1: two workers on one scope fight. The Worker enforces it: a request with the header `Service-Worker: script` is refused (403) for any path other than `/_artefact/sw.js` ([ARCHITECTURE.md](ARCHITECTURE.md#origin-isolation-dec-0002)). Open question 2 covers extension points.
- Caches are named `qa-<app>-v<N>` (shell) and `qa-<app>-blobs` (assets).

### 5.3 Updates

1. A new version goes live. The next navigation fetches the HTML from the network (network first), so an online user runs the new version at once.
2. The browser fetches `sw.js`, sees new bytes, installs the new worker, which precaches version N+1.
3. The new worker calls `skipWaiting()` and `clients.claim()`, then deletes shell caches other than N and N+1. Version N's cache is kept until the next activation, so a tab still on N can finish loading its files.
4. The runtime in an open page receives `update` (sdk.md §3) and the page may offer a reload. Pages that ignore it switch at their next navigation.

Offline, the installed app opens on the last version whose worker installed. That can be older than the live version; the runtime contract (sdk.md §15) keeps it working against the instance when it reconnects.

### 5.4 Push

The same worker handles `push` (shows the notification sent by `notify` or a job) and `notificationclick` (focuses an open window of the app or opens `url`). Every push shows a notification: browsers require user-visible pushes, and a worker that receives pushes without showing one may lose its subscription [sure for Chromium's `userVisibleOnly`; Apple documents the same requirement, likely].

## 6. iOS and iPadOS

What a artefact user meets on an iPhone. Figures are for iOS 16.4 and later unless stated; the instance does not support older versions.

| Topic                         | Behaviour                                                                                                                                                                                        | Mark          | What artefact does                                                                                       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- | -------------------------------------------------------------------------------------------------------- |
| Installing                    | No install prompt (`beforeinstallprompt` does not exist). The user uses Share, then Add to Home Screen.                                                                                          | sure          | The hub and each app show a short "Add to Home Screen" hint on iOS when not standalone, dismissable.    |
| Browsers                      | Since iOS 16.4, Add to Home Screen is also offered by third-party browsers (they all use WebKit).                                                                                               | likely        | Instructions mention Safari first.                                                                       |
| Default open mode             | A recent iOS release reportedly opens every site added to the Home Screen as a web app by default.                                                                                              | UNVERIFIED    | Test on the current release; do not rely on it.                                                          |
| Web Push                      | Only for web apps opened from the Home Screen; permission asked from a user gesture; one permission per installed app. No silent pushes.                                                        | sure          | `notify.status()` is `"unsupported"` in a Safari tab; `enable()` must be called from a click (sdk.md §12). |
| Badge                         | `navigator.setAppBadge()` works for Home Screen web apps with notification permission.                                                                                                          | likely        | Not in the SDK v1; pages may call the standard API directly.                                            |
| Storage separate from Safari  | A Home Screen web app does not share cookies or storage with Safari. Signing in in Safari does not sign the installed app in.                                                                  | likely        | Sign-in works inside the installed app (§8).                                                             |
| Storage eviction              | WebKit deletes script-writable storage of sites not used for 7 days in Safari; Home Screen web apps are not subject to that rule, but storage can still be cleared under disk pressure.          | likely        | The runtime treats its IndexedDB cache as disposable; the server is the source of truth. Calls `navigator.storage.persist()` where available (support UNVERIFIED on iOS). |
| Storage quota                 | Quotas changed with recent Safari versions; no figure is relied on here.                                                                                                                         | UNVERIFIED    | The runtime caps its own cache at 50 MB per app (sdk.md §5.10).                                         |
| Background work               | No Background Sync, no Periodic Background Sync. Scripts are suspended soon after the app leaves the foreground; the WebSocket drops.                                                          | sure          | Queued writes replay when the app is next opened. The runtime reconnects and resumes listeners on `visibilitychange` and `pageshow`. Jobs (sdk.md §13) run on the instance, not on the phone. |
| Manifest fields               | `name`, `short_name`, `icons` (since iOS 15.4), `start_url`, `scope`, `display`, `theme_color` are read; `apple-touch-icon` takes precedence for the icon; `shortcuts` are ignored.            | likely        | Send both the manifest icons and `apple-touch-icon`.                                                    |
| Splash screen                 | iOS does not build a launch screen from the manifest; it uses `apple-touch-startup-image` links, one per device size, or shows a plain screen.                                                 | likely        | Not generated in v1 (open question 3). The app's `background_color` on `<html>` keeps the flash short. |
| Navigation                    | Standalone mode has no back button and no URL bar. Links to another origin, including another artefact app or the hub, open in an in-app browser sheet, not in the other installed app.         | likely        | Cross-app views use imports (sdk.md §5.9), not links. Apps provide their own back navigation.           |
| Opening another installed app | A link cannot launch a different Home Screen web app.                                                                                                                                             | likely        | The hub does not try; it offers "Open" (browser sheet) and "Install" hints.                              |
| Dictation                     | `webkitSpeechRecognition` exists in Safari; whether it works inside a Home Screen web app has varied.                                                                                          | UNVERIFIED    | `use("dictation")` resolves `null` if the API is missing; pages keep typing available.                  |
| Downloads                     | `<a download>` in standalone mode may preview instead of saving.                                                                                                                                 | UNVERIFIED    | The `downloads` capability falls back to the Web Share API with a file (sdk.md §10).                    |
| Policy                        | Apple briefly removed Home Screen web apps in the EU in an iOS 17.4 beta (2024) and restored them before release. Platform policy can change.                                                   | sure          | Nothing to build; a reason to keep everything usable in a plain Safari tab too.                         |

## 7. Android and desktop

| Platform                    | Behaviour                                                                                                                                                                       | Mark       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Chrome on Android           | Installable when the manifest has a name, 192 and 512 icons, a `start_url`, `display` of `standalone`, `fullscreen` or `minimal-ui`, over HTTPS. Installed apps become WebAPKs with their own launcher icon. | sure       |
| Service worker requirement  | Chrome no longer requires a service worker with a fetch handler to offer installation.                                                                                          | likely     |
| Install prompt              | `beforeinstallprompt` is available; a page may capture it and offer its own button. The SDK does not wrap it in v1.                                                            | sure       |
| Push                        | Works in the browser tab as well as installed.                                                                                                                                  | sure       |
| Background Sync             | Available; the runtime registers a sync to replay queued writes when connectivity returns, if the API exists. Optional: replay on next open is the baseline.                   | sure (API) |
| Desktop Chrome and Edge     | Install from the address bar; apps open in their own window.                                                                                                                    | sure       |
| Safari on macOS 14 and later| File, Add to Dock installs a web app with its own window.                                                                                                                       | likely     |
| Firefox                     | Desktop Firefox does not install PWAs by default; Firefox on Android does. Push works; Web Speech recognition is not enabled by default.                                       | likely     |

## 8. Sign-in in installed apps

Installed apps must sign in where they run, because an installed iOS app has its own cookie jar (§6) and each app is its own origin.

Proposal, to align with the architecture document:

- **Passkeys scoped to the base domain.** The owner's passkey is registered with relying party id `example.com`. WebAuthn allows any subdomain to use a passkey whose RP id is a registrable suffix of its origin [sure: WebAuthn RP id rules], so `habits.example.com` signs in with the same passkey through its own `/_artefact/signin` page, with no redirect to the hub. Whether passkey prompts work inside an iOS Home Screen web app is **UNVERIFIED**; it must be tested first.
- **Pairing code** as fallback: the hub shows a six-digit code valid 5 minutes; the installed app's sign-in page accepts it and receives a session.
- The session is a host-only, `HttpOnly`, `Secure`, `SameSite=Lax` cookie on the app's origin, sliding 90 days, so an installed app rarely asks again.
- Offline with an expired session, the app still opens on its cached shell and data (read only from the cache); writes queue; the runtime fires `signedout` when the server refuses, and the page offers sign-in.

## 9. The hub as a PWA

- Installable at `https://example.com/`, with its own generated manifest (name from instance settings, default "artefact"), icon set (§4) and service worker caching the hub's shell.
- `shortcuts`: the four most recently opened apps (Android and desktop only).
- Push for instance alerts the owner opts into: a job failing three times, a hook rejecting deliveries, a quota near full, a new MCP grant.
- The hub lists apps and opens them on their own origin. It does not frame them: they would lose installability and their own storage. On iOS, opening an app from the installed hub shows the browser sheet (§6); the hub's app page therefore leads with "Add to Home Screen" for apps used daily.

## 10. Test matrix

Before the PWA work is called done, each line is checked on a real device, and the result replaces the mark in §6 and §7.

| Check                                                    | iPhone (current iOS) | iPhone (iOS 16.4) | Android Chrome | Desktop Chrome | macOS Safari |
| -------------------------------------------------------- | -------------------- | ----------------- | -------------- | -------------- | ------------ |
| Hub installs, opens standalone                           |                      |                   |                |                |              |
| App installs with its own icon and name                  |                      |                   |                |                |              |
| Passkey sign-in inside the installed app                 |                      |                   |                |                |              |
| Opens offline on cached shell, shows cached data         |                      |                   |                |                |              |
| Offline write, close app, reopen online: write replayed  |                      |                   |                |                |              |
| Push from a job arrives, click opens the right path      |                      |                   |                |                |              |
| New version: open app picks it up; `update` event fires  |                      |                   |                |                |              |
| Dictation works standalone                               |                      |                   |                |                |              |
| `downloads.save` saves a CSV                             |                      |                   |                |                |              |
| Safe areas correct in portrait and landscape             |                      |                   |                |                |              |

## 11. Open questions

1. **Icon rasterization**: resvg WASM in the Worker, rasterization in the hub, or PNGs from the assistant.
2. **App-provided service worker code**: a hook (`pwa.sw: "sw-extra.js"` imported by the generated worker) for apps that need custom caching, or never.
3. **iOS launch images**: generate `apple-touch-startup-image` sets when the icon changes (many sizes), or accept a plain launch screen.
4. **Badge and install prompt in the SDK**: wrap `setAppBadge` and `beforeinstallprompt`, or leave them to pages.
5. **Passkeys in iOS standalone mode**: if they fail, the pairing code becomes the primary path on iPhone.
