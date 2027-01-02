# Pilark

Your [pi](https://github.com/earendil-works/pi) sessions, wherever you are. Run `/remote` once, scan the QR code, and every pi session on your computer is on your phone: follow the work live, answer pi's questions from the lock screen, steer it, or just talk to it. It also runs beside your editor on a laptop or tablet: on a wide window, the files pi writes open next to the chat.

No server to install, no account, no third-party relay, no app store. It all runs inside pi, and everything between your phone and pi is end-to-end encrypted.

Pilark was called pi-mobile up to version 0.11.0 and is a fork of [jkeskikangas/pi-mobile](https://github.com/jkeskikangas/pi-mobile).

<p align="center">
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/04-transcript-dark.webp"><img src="docs/img/04-transcript-light.webp" width="250" alt="A pi session on the phone: tool steps with a change as a diff, the reply in readable markdown, another session's question as a bar at the top"></picture>&nbsp;&nbsp;
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/08-confirm-dark.webp"><img src="docs/img/08-confirm-light.webp" width="250" alt="pi asks permission to change a file; large Yes and No buttons above the composer"></picture>&nbsp;&nbsp;
<picture><source media="(prefers-color-scheme: dark)" srcset="docs/img/15-voice-dark.webp"><img src="docs/img/15-voice-light.webp" width="250" alt="Voice mode while pi needs you: an amber orb, the question card with big answer buttons, and Mute and End below"></picture>
</p>

## What you get

- **Answer pi from your pocket.** When pi asks something, any extension's question included (permission gates, pickers, text input), your locked phone buzzes. Tap, answer, and pi carries on. The question stays open in the terminal too; whichever side answers first wins.
- **Every session, every computer.** `/remote` shares every pi on the machine, running or started later; `/remote add box` puts a cloud box's sessions in the same list, with one tap on the phone. The list puts the session that needs you first, and a bar at the top tells you when another one is waiting.
- **Talk to it when you can't look.** Voice mode is a spoken conversation about the work: what pi did, why something failed, what's next. It speaks about behaviour and decisions, never file names or diffs, reads pi's questions aloud, and makes you name an irreversible action ("yes, push") before it happens.
- **Dictate prompts, get what you meant.** Speak in the terminal or on the phone; what lands in the editor is a clean prompt, with your self-corrections applied and spoken names matched to real ones in the repository.
- **Steer without breaking flow.** Follow streaming output and tool steps live, steer pi mid-run or queue a follow-up, stop it, switch model or thinking level, compact, attach a photo or any file (a PDF, a log: up to 10 MB, saved in `~/.pi/agent/pilark/inbox/` for pi to read).
- **Read the files pi writes.** Plans, source code and logs open from the step that wrote them or from a list, with Markdown formatted and code coloured. On a window at least 1000 px wide they open beside the chat, so you can read while you follow pi.
- **Quiet while you're at the desk.** If you've typed in any pi terminal on that machine in the last two minutes, the phone stays silent.
- **Nothing to run, nothing to trust.** No relay, server or account. A paired phone talks to pi directly over HTTPS on your Tailscale network (or your own HTTPS address), and every request and event is encrypted for that phone alone.

## Install

Pilark is published on GitHub Packages, so give npm [access to it](#access-to-github-packages) once, then:

```bash
pi install npm:@robin-w151/pilark
```

From a checkout: `pi install /path/to/pilark` (after `npm install && npm run build`), or try it once with `pi -e ./src/index.ts --remote`.

### Access to GitHub Packages

GitHub Packages asks for a token even to download. Do this on every computer that installs Pilark, including the ones you [add over SSH](#several-computers-a-laptop-and-cloud-boxes):

1. Create a [classic personal access token](https://github.com/settings/tokens/new) with only the `read:packages` scope. Fine-grained tokens don't work with GitHub Packages.
2. Add these lines to `~/.npmrc`, with your token in place of `<TOKEN>`. Only packages under `@robin-w151` then come from GitHub; everything else still comes from npmjs.com.

   ```ini
   @robin-w151:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=<TOKEN>
   ```

3. Keep the file to yourself: `chmod 600 ~/.npmrc`.

If npm answers 401, the token is missing, wrong or expired. If it answers 403 or 404, the token lacks `read:packages` or can't see the package, or the `registry` line is missing.

## Use

In any pi session on your computer:

```
/remote
```

That's the setup. The first time it shows a QR code: scan it, the panel closes by itself, and the phone stays paired. From then on `/remote` shows which sessions are shared and the address to open on your phone. Add that page to your Home Screen; on iPhone, then pair the Home Screen app itself (see [Pair the iPhone Home Screen app](#pair-the-iphone-home-screen-app)).

```
/remote pair             pair another device
/remote off              stop sharing this session, or every session on the machine
/remote devices          paired devices; pick one to revoke
/remote settings         HTTPS address (automatic with Tailscale), port
/remote add <ssh-host>   add a computer you can reach over SSH; your phone approves it
/remote remove <name>    remove an added computer from your phone
```

`pi --remote` shares a single session without sharing the whole machine.

`/close` quits this pi and closes its herdr tab; the last pi on the machine starts a new session instead, so your phone can still reach it. (If you had your own `/close` extension, remove it: Pilark now ships it.)

On the phone:

- Sessions are sorted by who needs you: asking a question, then working, then idle, each with its task and latest reply.
- **⋯** on a session in the list renames it or closes it (the same as `/close`); the menu offers both for the session on screen.
- **Resume** under the list opens a closed session again, with its conversation. It needs [herdr](#herdr-optional).
- The header says what the open session is doing ("Working · 0:42", "Needs you · Allow file change?").
- Tool calls are single rows (Read, Ran, Edited…); tap one for its output. Failures open with their error; edits show a diff.
- **Web search** under **⋯** turns pi's web search off and on for the session, whichever extension or MCP server provides it. It shows only when the session has one. If yours isn't recognised, name its tools in `~/.pi/agent/pilark/config.json` as pi lists them, for an MCP tool with its server: `"webSearchTools": ["my_lookup", "mcp__myserver__lookup"]`. It covers search tools only (with pi-web-access: `web_search` and `source_check`): pi can still open pages with a fetch tool or `curl`.
- Text files pi writes or edits, such as plans, source code and logs, have **Open** on their row: read Markdown formatted, with its code blocks coloured and its Mermaid diagrams drawn, on the phone, and jump between its sections with **Contents**; source code is coloured, and other files show as they are. Copy or download them from **⋯**. **Files** in the menu lists the session's, sorted by latest change, name or type, with a search from five files on. On a window at least 1000 px wide, such as a laptop's or a tablet's in landscape, files open in tabs beside the chat, so you can read them while you follow pi and write. Drag the line between the two to give one of them more room, or choose **Full width** to read without the chat; a bar still tells you when pi asks something.
- Tap one of your messages to **redo from here** (pi goes back to just before it and sends it again), **edit and redo** (its words, and its images and files: remove some, add others), cite it, or copy it. It works like picking that message in `/tree`: what came after stays in the session's history, but files pi changed stay changed. It stops pi first if it is working. In the terminal, `/redo` sends your last message again.
- Mermaid diagrams in pi's replies are drawn in the app's colours. Tap one to see it in full size, or to copy its code.
- Select text in a reply and tap **Cite** to quote it in your next message (as a Markdown `>` quote, with room for your question). In a file it works the same way, and the quote names the file. Your own messages have **Cite** in the sheet that opens when you tap them.
- Only the session on screen streams its output, so ten busy sessions cost little battery or data.
- What you send from the phone is echoed in the terminal as `From <device>: …`.

### Pair the iPhone Home Screen app

On iPhone, the Home Screen app doesn't share Safari's storage, so pairing Safari doesn't pair the app. Scanning a code with the Camera app opens it in Safari. To pair the app itself:

1. Open Pilark from its Home Screen icon and tap **Connect to pi**.
2. In pi on your computer, run `/remote pair`.
3. Tap **Scan QR code** and point the camera at the code. Or tap **QR code from picture** and choose a screenshot of it, for example from an SSH session on the phone. Or paste its link into **Pairing link** and tap **Connect**.

Each code works once and expires after 10 minutes, so use a fresh one if Safari already took it.

### HTTPS and lock-screen notifications

Phones reach Pilark only over HTTPS: the hub listens on this computer's loopback address alone, never on Wi-Fi or a tailnet IP, and the QR code never carries a plain-HTTP address. Install [Tailscale](https://tailscale.com) on the computer and the phone, and `/remote` does the rest: it puts Pilark behind `tailscale serve` (private to your tailnet, with a real certificate) and puts that address in the QR code. It reuses a serve you already have for the port, never changes other serve settings, and skips port 443 when another program holds it (then the address ends in `:8443`). If your tailnet hasn't enabled HTTPS yet, `/remote` shows Tailscale's one-click link instead of a QR code and finishes by itself once you click it; without Tailscale it says to install it.

The app offers to turn notifications on (also under **⋯**). On iPhone, add the page to the Home Screen first (iOS 16.4+). If notifications don't arrive, `~/.pi/agent/pilark/push.log` says why each failed push was refused (the push service's status and reason). To use your own HTTPS address instead (a reverse proxy, or a public one such as Tailscale Funnel), set it in `/remote settings` (`publicUrl` in `config.json`; it must start with `https://`); `"tailscale": false` turns the automatic setup off.

## Voice

In the terminal, dictation and voice mode need [ffmpeg](https://ffmpeg.org) for the microphone and speaker (`brew install ffmpeg` or `apt install ffmpeg`).

Design notes, research and verification: [docs/voice.md](docs/voice.md).

### Dictation: speak instead of typing

In the terminal press **alt+m** (or `/dictate`), talk, then press **Enter**. On the phone, **hold the mic** in the composer and let go, or tap to start and tap ✓.

What lands in the editor is the message you meant, not a transcript: corrections applied ("null, no wait, undefined" → `undefined`), fillers gone, several asks turned into a list, and spoken names matched to real ones ("get user by ID in off dot ts" → `getUserById` in `src/auth.ts`). Anything ambiguous is listed as *Unclear* instead of guessed. You review it and send.

- **Edit by voice.** With text in the editor, "make that a list" or "drop the second point" edits it. Names you correct are remembered.
- **On-device recognition on a Mac.** On macOS 26 it uses Apple's SpeechAnalyzer: free, private, with live text while you talk (a small Swift helper compiles on first use; needs the Xcode command-line tools). Elsewhere, use your own speech server (`sttUrl` and `sttModel`, such as oMLX with Qwen3-ASR), or set `OPENAI_API_KEY` for `gpt-4o-transcribe`. A server set in `sttUrl` is used on a Mac too; `"stt": "apple"` keeps on-device recognition there.
- **Talk it through, get a draft.** In the terminal, a long dictation (about 30 seconds, or sooner when you describe rather than ask) becomes a draft that forms on a full screen while you talk: points appear and change at each pause, changes glow, corrections keep the later version, asides go under *Also mentioned* and ambiguities under *Open questions*. Pauses don't end it; Enter finishes, then the draft is checked once against everything you said. Refine it by voice (alt+m) or by typing; Enter sends it, Esc puts it in the editor. What you said is kept on disk until the draft is sent (7 days at most). **On the phone** the same happens in the composer: the recording is sent to your computer in chunks while you talk, the composer grows into the draft (rendered, changes glowing), ✓ finishes and checks it; then dictate a change, **Edit as text**, **Send**, or **Keep as text** (✕ while you talk keeps it as text too).
- `/dictate raw` (verbatim), `/dictate undo`, `/dictate send` (send right after), `/dictate status`.
- Terminal dictation without the phone: install just [pi-speech](packages/pi-speech/README.md) from a checkout. Pilark includes it.

### Voice mode: a conversation when you can't look

Tap the **voice-mode button** (the blue waveform circle at the right of the composer, where Send appears once you type) or choose **Voice mode** in the menu. Talk; pi answers out loud. On the computer itself, open `http://127.0.0.1:7878` and use its microphone and speakers.

- **About intent, not code.** It talks like an engineer on a walk: behaviour, decisions, risks, what's left. The full written answer stays in the transcript for later.
- **Sounds for state, words for news.** A tone when it hears you, a soft tick while pi works, a chime when it's done or needs you. It speaks up for outcomes, questions, and significant actions that failed (deploys, pushes, deletes, production data).
- **Ask anything, any time.** "What's it doing?", "why did that fail?", "switch to the api session", "say that again". Talk over pi and it quiets at once; an "mm-hmm" or a cough doesn't cut it off. "Stop" stops the voice, never pi's work; "stop pi" or "cancel that" stops pi.
- **Answer pi's questions by voice or with a tap.** Irreversible actions need the action named: "yes, push", not "yeah". If you just asked for exactly that, it says "Deploying to production, say stop to cancel" and goes ahead after four seconds unless you stop it.
- **pi knows you're listening.** While voice mode is on, the agent is told you can't read: outcome first, one clear question when it needs you.
- **Pick its voice.** Four voices (Marin, Coral, Cedar, Ash: two feminine, two masculine), each with its own delivery and pace and a sample to hear first. The voice changes how pi sounds, never what it says. It is set per phone, from the menu or voice mode.
- **Built for busy hands.** A screen-sized circle for push to talk in wind or traffic (hold while you talk, or tap to start and stop), the headset play/pause button as a tap where the phone allows it, and just two buttons, Mute and End. **Eyes-free / Can glance**, push to talk and the voice are in voice settings, or say "push to talk" or "I can glance".

**In the terminal too:** `/voice` (or alt+v; alt+shift+v on Windows and WSL) talks with pi through headphones while its answers stay on screen. The voice says how it went and when you're needed, in one sentence, shown above pi's answer as a *said* line; everything else is text. It waits while you type, plays a sound at once for a question or a failure, and "go quiet" or "I can't look" (or `/voice quiet|eyes-free|normal`) switch to sounds only or longer briefs. Say "rename it to the following" and the words wait in the editor for you to type the rest; Enter or "send" sends one message. Talking over the voice stops the voice, never pi; "stop pi" stops pi.

It uses a realtime speech model (`gpt-realtime-2`) over WebRTC straight from the phone, opened by pi with your ChatGPT sign-in or `OPENAI_API_KEY`; no token or audio passes through your computer. When realtime isn't available (no ChatGPT sign-in or `OPENAI_API_KEY`), it falls back to basic voice: recognition on your computer, a spoken brief, and the phone's speech (or any OpenAI-compatible speech endpoint via `ttsUrl`, such as a local Kokoro).

Limits: on the phone, voice needs the HTTPS address. Voice stops when the iPhone locks, because iOS takes the microphone away from web apps then; voice mode keeps the screen awake so it doesn't lock by itself. Web apps can't use CarPlay; audio plays through the car as usual. Settings are in `~/.pi/agent/pi-speech/config.json`: `stt` (`auto`/`apple`/`openai`/`local`; `auto` uses `sttUrl` whenever it is set), `sttUrl`, `sttModel`, `sttKey` (recognition from your own OpenAI-compatible server), `locale` (e.g. `"fi-FI"`), `model` (`provider/id` for dictation and spoken briefs), `realtime` (`auto`/`off`; `off` turns voice mode off: the phone hides its button and keeps the mic button for dictation), `realtimeModel`, `realtimeVoice` (used until a phone picks a voice), `turnDetection` (`semantic`/`server`), `tts` (`auto`/`off`), `ttsUrl`, `ttsModel`, `ttsVoice` (likewise; kept for local servers other than Kokoro), `ttsKey`, `afterDictation` (`review`/`send`), `reducedMotion` (draft changes get a margin mark instead of a fading glow), `voiceSwitch` (terminal voice mode: `normal`/`quiet`/`eyes-free`). `PI_SPEECH_MIC` picks the terminal's microphone; `PI_SPEECH_PLAYER=file:<wav>` records terminal voice mode instead of playing it.

## herdr (optional)

If you run pi inside [herdr](https://herdr.dev), Pilark adds three things; outside herdr they switch off:

- **herdr's sidebar shows pi's questions.** Any pi dialog marks the pane *blocked*, so herdr and your phone agree on who needs you.
- **Session names carry over.** Rename a session, on the phone or with pi's `/name`, and its herdr tab gets the name, also in place of a label you gave it. A tab with several agents keeps its label. The agent gets the name in herdr's format ("Bug hunt" becomes `bug-hunt`), unless you named it yourself, because herdr's commands find it by that name. Opening a named session names the tab and agent too, where they have no name of their own.
- **Start sessions from the phone.** Sessions → **New session**: pick a folder and an optional first prompt. herdr opens a tab there, starts pi, and the phone opens the new session. If pi finds settings, extensions or skills for the folder and you haven't told it yet whether to trust the folder, the phone asks first; otherwise pi would wait for the answer in its terminal. The star beside a model in the model picker makes it the default for these sessions, remembered on this phone; without one, or where that model isn't available, they start with the default from pi's settings.
  Sessions → **Resume** lists the closed pi sessions of a computer, the 100 latest first, with a search by name, first prompt and folder. Tap one: pi starts in a new herdr tab in the session's folder, with its conversation and its own model, and the phone opens it. It asks about trust in the same way. Sessions open in a pi that is shared aren't listed. One that is open in a pi you don't share (`/remote off`, or a pi without Pilark) looks closed: don't resume it, because two pis would write to the same session.

## Several computers: a laptop and cloud boxes

Every session on every computer, in one list on the phone, each labelled with its computer. A cloud box keeps working while your laptop sleeps, so it suits sessions you steer from the phone.

1. **Once:** run `/remote` on your laptop and scan the QR code.
2. **For each new box:** in pi on the laptop, run `/remote add <ssh-host>` (or ask pi to; scripts can run `npx @robin-w151/pilark add <ssh-host>`). Your phone asks "Add box?"; tap **Add** and its sessions join the list. No QR code, no keys to copy.
3. **When a box goes:** `/remote remove box`, or remove it on the phone under **⋯ → Computers**.
4. **Every day:** one list. While the laptop sleeps it shows as "Offline since 14:02"; the boxes keep working and keep sending notifications, and the app still opens. Voice mode can switch between computers ("the api session on the box"), and **New session** and **Resume** let you choose the computer.

No computer you already use can reach the new one? Run `/remote pair` on it, then on the phone **⋯ → Computers → Add a computer** and scan its QR code, choose a picture of it or paste its link.

`add` sets Pilark up on the box over SSH: it runs `npx @robin-w151/pilark` there, so the box needs Node.js and its own [access to GitHub Packages](#access-to-github-packages). It also needs Tailscale there, with HTTPS turned on for your tailnet (it tells you the exact fix if not). Your phone needs Tailscale too. Machine names appear in public certificate logs as `box.<tailnet>.ts.net`, so name machines accordingly. Run pi on the box inside herdr or tmux so it survives your SSH disconnects. Pilark only listens on loopback; phones reach it through Tailscale HTTPS. Design: [designs/multi-machine.md](designs/multi-machine.md).

## Security

- **Pairing.** `/remote` creates a single-use key valid for 10 minutes, carried in the QR URL's `#fragment`, which browsers never send to a server. The phone uses it to receive its own long-lived device key.
- **Transport.** Every request and event is sealed with the device's key (NaCl secretbox). Requests carry a timestamp and nonce, and replays are rejected. There are no bearer tokens or cookies to steal; Tailscale or a proxy sees only ciphertext.
- **Devices.** Every paired device has full control, so pair only your own. Each can be revoked on its own (`/remote devices`, or from the phone).
- **Several computers.** Your phone talks to each computer directly, with its own key on each; no computer relays another's sessions or can drive them. A new computer joins only when a computer you already use adds it over SSH and you tap Add on the phone (in the app, or on the notification on Android). Keys travel over SSH and the existing encrypted channel, never on a command line. All your computers sign notifications with one key, which changes whenever you remove one.
- **Notifications.** Encrypted to your browser (RFC 8291), so the push service can't read them.
- **Local link.** pi processes join over loopback with a secret in `~/.pi/agent/pilark/` (mode 0600).
- **Caveat.** A paired full-control device can do anything pi can, so revoke lost phones.

Where your data goes, and what the phone stores: [PRIVACY.md](PRIVACY.md).

## How it works

```
 phone ──sealed HTTP + SSE──▶ hub (inside one pi) ◀──loopback link── other pi processes
       └─sealed HTTP + SSE──▶ hub on another computer (one connection per computer)
```

- **One hub per machine.** Whichever pi binds the port hosts it; the others link to it. If that pi exits, another takes over within a second and the phone reconnects to the same address.
- **Nothing lost on reconnect.** Events carry sequence numbers and a replay buffer, so a phone that drops off catches up exactly.
- **Dialogs from any extension.** pi gives every extension the same `ctx.ui`, so wrapping `select`, `confirm` and `input` covers them all; whichever side loses is dismissed.

## Compared with other pi remotes (October 2026)

| | Pilark | [remote-pi](https://www.npmjs.com/package/@hk_net/remote-pi) | [@mipsel64/pi-remote-control](https://www.npmjs.com/package/@mipsel64/pi-remote-control) | [@pixu1980/pi-remote](https://www.npmjs.com/package/@pixu1980/pi-remote) | [pi-remote-control](https://www.npmjs.com/package/pi-remote-control) (Pi Relay) |
|---|---|---|---|---|---|
| Extra infrastructure | none | relay + native app | `prc` server binary + password | relay (third-party by default) + hosted PWA | daemon + iOS app + push gateway |
| Content visible to the relay or server operator | no (end-to-end encrypted) | yes, per its docs | runs on your machine | relay, unless self-hosted | not stated |
| Answer any extension's dialogs from the phone | **yes** | no | notifies only | pi-ask questions | not stated |
| Every pi on the machine, one pairing | yes | yes (agent mesh) | yes (central server) | per-directory room | per session toggle |
| Lock-screen notifications | Web Push (HTTPS) | native app | Web Push (HTTPS) | Web Push | APNs via a gateway |
| Several computers in one list | yes, phone to each computer, no relay; add one from pi or by QR | yes (agent mesh, via its relay) | not stated | not stated | not stated |

The others have things this doesn't: native apps in the app stores (remote-pi, Pi Relay), an agent-to-agent mesh across machines (remote-pi), and transcripts of sessions that have since closed (mipsel64). Pilark resumes a closed session, but doesn't show it without starting pi.

## Development

```bash
npm install
npm test            # crypto, Web Push, hub, voice and the extension against a fake pi
npm run test:sw     # the service worker, in Chrome (CHROME=/path/to/chrome when it isn't in the usual place)
npm run typecheck
npm run check       # type checks the phone app (web/)
npm run build       # the phone app, into web/build; a checkout has none until you run this
npm run ui          # a hub with scripted sessions for working on the phone app
npm run dev         # the phone app with hot reload, on the hub of `npm run ui` running beside it
```

Before changing the phone app, read [docs/ui.md](docs/ui.md) and [docs/design-principles.md](docs/design-principles.md).

## License

[MIT](LICENSE). Based on [pi-mobile](https://github.com/jkeskikangas/pi-mobile) by Jarno Keskikangas.
