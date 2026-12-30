# Pilark privacy policy

_Last updated: 28 December 2026. Applies to the Pilark web app and the Pilark extension that serves it._

## The short version

**The developer of Pilark collects nothing.** There is no account, no analytics, no tracking, no advertising and no server run by the developer. The app talks to the computers you pair it with, to OpenAI when you use voice mode, and, only if you turn notifications on, your computers send encrypted notifications through your browser's push service.

## Where your data goes

| What | Goes to | Why |
|---|---|---|
| Your messages, sessions, answers, images, files and dictated text | **Your own computers** running pi, the ones you paired | That is the app's job: it is a remote control for pi on your computer. Everything between the phone and your computer is end-to-end encrypted with a key made at pairing; nothing in between (Tailscale, a reverse proxy) can read it. pi itself sends your prompts to the AI model you set up in pi. |
| Your voice in **voice mode** | **OpenAI**, directly from your phone (realtime speech), using your computer's ChatGPT sign-in or OpenAI API key, together with the session's recent messages and tool results that your computer gives the realtime model as context; and **your computer**, which gets what you say and pi's replies as text | To hold a spoken conversation. OpenAI processes this under [OpenAI's privacy policy](https://openai.com/policies/privacy-policy/) and your OpenAI or ChatGPT account. |
| Your voice in **basic voice** (when realtime voice isn't available) | **Your computer**, which turns it into text and may speak replies using the speech services it is set up with (OpenAI or another provider). Without one for speaking, your browser's own speech reads the replies | Voice mode without the realtime model. |
| Your recording in **dictation** | **Your computer**, which transcribes it with its speech service and tidies the text with its AI model (either may be OpenAI or another provider) | To turn speech into text you can review before sending. |
| A notification (only if you turn notifications on) | **Your browser's push service**: Apple for Safari and iPhone Home Screen apps, Google for Chrome, Mozilla for Firefox. Your computer sends it there directly | So you hear when pi finishes or needs you. The text is encrypted to your browser (RFC 8291), so the push service can't read it. It sees your subscription's address, your computer's IP address and public push key, and when a notification is sent, how large it is and how urgent. |
| The camera picture while you scan a pairing code, or the picture of one you choose | Nowhere: the code is read on the phone | To pair without typing. |

The browser asks for the microphone, the camera and notifications before the app can use them. You can take each back at any time in the browser's or the phone's settings for this site; notifications also under **⋯ → Turn off notifications**.

## What stays on your phone

In the browser's storage for the app's address (a Home Screen app on iPhone has its own, separate from Safari's):

- The list of paired computers and their keys.
- Your settings: how messages are sent, how sessions are sorted, the default model for new sessions, your voice preferences, and the last session you looked at.
- A copy of the app's own files, so it opens while your computer sleeps. Sessions and messages are never in it.
- Your notification subscription, which the browser keeps, if you turned notifications on.

A dictation recording is held in memory only, until it has been sent or cancelled.

Your computers keep their own data under your control: pi's sessions, the list of paired devices, their notification subscriptions, files you attached, and dictation transcripts; see the [README](README.md).

## Deleting your data

- **Unpair** in the menu (**Unpair this device**, or remove a computer), or revoke the phone on the computer with `/remote devices`. The phone deletes its keys. A computer deletes its record of the phone, with its notification subscription, once it is told: **Unpair this device** tells only the computer that serves the app, and a computer that is asleep isn't told at all, so check `/remote devices` on the others.
- **Delete the Home Screen app, or the site's data in the browser's settings,** to remove everything stored on the phone.
- For audio already sent to OpenAI, see OpenAI's privacy policy and your OpenAI account settings.

## Children

Pilark is a tool for software developers and is not directed at children.

## Changes

If the app ever sends data to someone new, this page changes first.

## Contact

The maintainer of Pilark: https://github.com/Robin-w151.
