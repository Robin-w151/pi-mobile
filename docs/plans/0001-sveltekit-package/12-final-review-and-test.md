# 12: Final review and test

**Epic:** [0001 SvelteKit shell and npm package](README.md)
**Owner:** Human
**Status:** Done
**Depends on:** 11
**Size:** M — little code to read closely, but a broad test on the real iPhone

## User story
As the owner of this project, I want to review and test all changes of epic 0001 before it is marked done, so that nothing stays live that I haven't seen working.

## Description
Final gate of the epic. The iPhone part matters most: it is the first real test of the new service worker, and epic 0002 builds on it.

### Runbook

#### Prerequisites
- [ ] All other stories of this epic are Done
- [ ] `<VERSION>` from story 10 runs in the sandbox
- [ ] A Mac with Node 22 or newer, and Chrome
- [ ] The iPhone with the existing Home Screen app. Don't delete or reinstall it.

#### 1. Review the changes
```zsh
git fetch && git diff 3031b96...origin/main --stat -- . ':!native' ':!relay' ':!site'
```

| Story | Main files changed | Look closely at |
|-------|--------------------|-----------------|
| 01 Remove native apps | `src/hub.ts`, `src/store.ts`, `web/src/legacy/` | Old `push.json` files keep their keys and subscriptions |
| 02 Screenshot baseline | `test/ui/compare.mjs` | The list of shots that may change |
| 03 Single package | `package.json`, `bin/pi-mobile.mjs` | Name, registry, dependencies |
| 04 Hub | `src/hub.ts` | The security policy has no `'unsafe-inline'` for scripts |
| 05 SvelteKit shell | `web/vite.config.js`, `web/src/routes/` | Old scripts were moved, not changed |
| 06 Service worker | `web/src/sw.js` | `/api/` is never cached, old caches are removed |
| 08 CI | `.github/workflows/ci.yml` | Read-only permissions, job names `check` and `shots` |
| 09 Release | `.github/workflows/release.yml`, `.changeset/` | Permissions, and when it publishes |

#### 2. Set up a test environment
1. **Get a clean checkout**
   ```zsh
   git clone https://github.com/Robin-w151/pi-mobile.git ~/tmp-pi-mobile && cd ~/tmp-pi-mobile
   npm ci
   ```
   **Expected:** no errors.

#### 3. Run automated checks
```zsh
npm run build
npm test
npm run typecheck
npm run check
npm run shots -- --only app,pairing --theme dark --width 390
```
**Expected:** all succeed, with no failed or cancelled tests.

#### 4. Manual test cases
On the iPhone, in the Home Screen app, unless noted.

| # | Covers | Steps | Expected | Result |
|---|--------|-------|----------|--------|
| T1 | G2, G5, 05 | Open the app, open a session, send a message, watch the reply, answer a question from pi | Works and looks as before | Pass |
| T2 | G6, 05, 11 | Check the computer list, session sort and voice settings | Same as before the switch | Pass |
| T3 | G6, 06 | Without touching notification settings, lock the phone and let pi finish | A notification arrives. Tapping it opens that session. | Pass |
| T4 | G3, 06 | Turn on flight mode, close the app fully, open it | The app opens and says it can't reach pi | Partly: the app opens, but loads forever (finding 1) |
| T5 | G3, 06 | Turn flight mode off | The app reconnects by itself | Pass |
| T6 | 05 | Attach an image and a file, send both | Both arrive | Pass |
| T7 | 05 | Type a long message, dismiss the keyboard, scroll the transcript | No gap or jump around the keyboard | Pass |
| T8 | 01, 05 | Dictate a short message, then use voice mode for a minute | Both work. Voice stops when the phone locks, as before in the web app. | Pass |
| T9 | 05, 06 | In Safari, pair with a new link from `/remote pair`, by QR code | It pairs. The Home Screen app stays paired. | Pass |
| T10 | 01 | In pi, run `/remote settings` | No iPhone push entry | Pass |
| T11 | 04 | On the Mac, in the clean checkout: `rm -rf web/build && PI_CODING_AGENT_DIR=$(mktemp -d) npx pi -e ./src/index.ts`, then type `/remote`. Afterwards, quit pi and run `npm run build`. | A clear message says to run `npm run build`. A panel about Tailscale may show too. | Pass (checked by Claude) |
| T12 | G4, 08, 09 | Look at the last pull request and the release run | Checks ran, and the version was published once | Pass (checked by Claude on GitHub) |
| T13 | 03 | Only if you use several computers: `/remote add <host>` | It works, or says the computer needs access to GitHub Packages | Skipped: optional |
| T14 | G1 | Look through `README.md` and `PRIVACY.md` | No native apps, no push relay | Pass (checked by Claude) |
| T15 | G2, 02 | Read the baseline result in [story 02](02-screenshot-baseline.md) and the comparison in the pull request of story 05 | Only shots on the list of exceptions differ | Pass (checked by Claude) |
| T16 | G5, 03 | In the sandbox: `find ~/.pi -type d -path '*node_modules/pi-speech'` | It finds nothing | Pass |
| T17 | G4, 07, 10 | On GitHub, look at the version pull request and at `Settings → Branches` | GitHub Actions opened it. `main` requires `check` and `shots`. | Pass (checked by Claude on GitHub) |

#### 5. Outcome
- **Pass:** set this story and the epic's Status to Done. Then do the [follow-ups](README.md#follow-ups-outside-this-repo) on claude.ai, delete the `~/pi-mobile-backup-…` folder in the sandbox and `~/tmp-pi-mobile` on the Mac. Epic 0002 can start.
- **Fail:** write each problem under Findings (test number, what happened, what you expected). If the phone is unusable, roll back as described in [story 11](11-switch-sandbox.md). Claude turns findings into fix stories before this checkpoint. Then repeat it.

#### Troubleshooting
- **T3: no notification** → look at `~/.pi/agent/pi-mobile/push.log` in the sandbox, and note it as a finding before turning notifications off and on.
- **T4: blank page** → open the app once with a connection, wait ten seconds, then try again. If it stays blank, it's a finding.
- **pi doesn't notify while you type in a terminal** → this is intended for about two minutes after typing.

## Findings
1. **T4, minor:** in flight mode the app opens from its copy, but shows an endless loading indicator instead of saying that it can't reach pi. The user rates it as not important, so it doesn't hold up the epic. Not investigated yet. Epic 0002 rebuilds this screen.

## Acceptance criteria
- [x] Code changes of all stories reviewed; no open concerns (or concerns recorded as findings). (Claude reviewed #28 on 23 December 2026 and fixed its seven issues. The user accepted that as the review.)
- [x] Automated checks pass. (Run by Claude on 23 December 2026 in a clean checkout of `97e7c1b`: 287 tests, both type checks and the `app` and `pairing` shots.)
- [x] Every manual test case passes, covering every epic goal and every story's acceptance criteria. (T4 passes in part, accepted by the user as finding 1. T13 is optional and was skipped.)
- [x] User signs off; epic Status set to Done. (23 December 2026)

## Out of scope
- Fixing problems found here. They become new stories.
