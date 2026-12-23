# 01: Remove native apps and push relay

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** –
**Size:** M — mostly deletion, but it touches the hub, the store, two web scripts and about 17 documents

## User story
As the maintainer, I want the native apps and everything that serves only them removed, so that the rest of the refactor has less code to carry.

## Description
Nothing in the web app depends on the native apps. Delete them, then remove the hooks they left in the hub, the store, the settings and the web scripts.

**Move first:** `native/fixtures/crypto-vectors.json` to `test/fixtures/crypto-vectors.json`. Update `VECTORS_PATH` and the comment in `test/vectors.ts`, and the test title in `test/crypto.test.ts`.

**Delete:** `native/`, `relay/`, `site/`, `src/apns.ts`, `src/relay.ts`, `test/apns.test.ts`, `test/relay.test.ts`, `plans/native-apps.md`, `plans/native-android.md`, `docs/native-research.md`, `designs/notifications.md` (it describes only the relay).

**Hub (`src/hub.ts`)**
- `attention()`: keep only the Web Push branch.
- Remove `HubOptions.apns` and `relay`, `apnsClient()`, `relayClient`, and the `close()` call.
- `hub` reply: remove `apns`, `apnsOn`, `relay`, `relayOn`. Keep `pushOn` and the rest.
- `push` request: accept only `subscription`.
- Both places that revoke devices also call `setApns` and `setRelay`; remove those calls.

**Store (`src/store.ts`)**
- Remove `Config.apns` and the APNs and relay entries in `PushStore`.
- An existing `push.json` or `config.json` that still has these fields must load. `vapid` and `subs` must survive unchanged. The old fields disappear from `push.json` at the next save.

**Settings (`src/index.ts`):** remove "iPhone push" from `/remote settings`, its command description and the `apnsKeyProblem` import. Remove other imports that become unused.

**Web scripts**
- `web/app.js`: remove `toNative`, `callNative`, `refreshNativePush`, `revokeConsent`, `setNativePush`, `nativeKeyboard`, and every `window.PiNative` branch. Keep the browser path of each branch, for example `visualViewport` for the keyboard and the camera for scanning.
- `web/voice.js`: remove `native()`, `nativePost`, `NATIVE_REC`, `dropNativeTake`, `startNativeVoice` and the `PiNative` block at the end. `setPref` keeps its local part. Check what `dict.gen` and `dict.level` still do before removing them.
- Keep the "native switch" haptic trick in `web/voice.js`. That is an HTML control, not the native app.

**Documents:** `README.md` (iPhone app, iPhone push, Android app, the comparison table, voice limits), `PRIVACY.md`, `AGENTS.md`, `docs/ui.md`, `docs/design-principles.md`, `docs/voice.md`, `docs/voice-best-practices.md`, `designs/multi-machine.md`, `plans/multi-machine.md`, the comment at `test/ui/fixture.ts:385`. State plainly that voice stops when the iPhone locks.

**`PRIVACY.md` stays** (decided by the user), rewritten for the web app only: what goes to OpenAI for voice, what push services see, what stays on the phone, how to delete it. Remove the app stores, the relay (with its use of Firebase), and upstream's web address, which this fork doesn't control.

In `AGENTS.md`, also remove the note about the two cancelled relay tests.

## Acceptance criteria
- [x] Given the repo, when searching with `rg -i "PiNative|toNative|callNative|nativePost|NATIVE_REC|apns|relayUrl|RelayClient"` outside `docs/plans/`, then only tests, code for old saved fields, and the README's comparison table ("APNs via a gateway", about another project) match.
- [x] Given a `push.json` with `vapid`, `subs`, `apns` and `relay`, when `PushStore` loads it, then the VAPID key and subscriptions are unchanged.
- [x] Given a `config.json` with `apns`, when the hub starts, then it starts normally.
- [x] Given a subscribed device, when pi needs attention, then Web Push is sent as before, and a `gone` result still removes the subscription.
- [x] Given `/remote settings`, when opened, then it offers the HTTPS address, the port and Done.
- [x] `npm test` has no failed or cancelled tests, and `npm run typecheck` is clean.
- [x] No document links to a deleted file.

## Technical notes
- `package.json`: remove the `test:relay` script and the native apps from `description`.
- `test/pack.test.ts` checks that `native/` isn't packed. Keep the check for key files (`.p8`, `.pem`) and rename the test. Story 03 extends it.
- More that only served the native apps is gone too: `PiDraft.whole` in `web/draft.js` (a whole recording checked for a draft), and `--kb-ms` in `web/app.css` and `keyboard()` (the app's keyboard duration; always 0 in a browser).
- `loadConfig` keeps unknown fields, so an old `apns` entry stays in `config.json`, unused.
- Leave `src/webpush.ts` alone. The user's iPhone uses it.
- Upstream's research notes (`docs/voice-research*.md`) use "native" for audio models. Leave those lines.

## Testing
- Add store tests for the old `push.json` and `config.json` fields.
- Run `npm test`, `npm run typecheck` and `npm run shots -- --only app,voice,pairing,scan --theme dark --width 390`.

## Out of scope
- Renaming the package (story 03).
- Rewriting git history. `native/` (59 MB) stays in it.
