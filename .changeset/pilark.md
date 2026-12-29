---
"@robin-w151/pilark": major
---

pi-mobile is now **Pilark**: pi plus lark, a bird that sings while it flies. The app, the package `@robin-w151/pilark`, its command `pilark` and the repository have the new name. What it does stays the same. It doesn't work together with pi-mobile and doesn't move your data by itself, so switch all your computers and your phone.

**How to switch**

1. On each computer, close every pi, then run:

   ```bash
   pi install npm:@robin-w151/pilark
   pi remove npm:@robin-w151/pi-mobile
   mv ~/.pi/agent/pi-mobile ~/.pi/agent/pilark
   ```

   Move the folder before you start pi again. It keeps the computer's settings, its identity and the files you attached.
2. Start pi. On your phone, open the app's address in the browser and add it to your Home Screen again.
3. Run `/remote pair` in pi and scan the code in the new app. Do this for each computer. Then remove the old app from your Home Screen, and revoke the phone's older entry in `/remote devices`.

**What gets lost**

- The phone's pairing, and what the phone remembers: how lists are sorted, the default model, the voice settings and where the line between chat and file is.
- In sessions from before, files you attached show as a line with their old path, and a web search you switched off is on again.

**What else changes**

- **A new icon**: a lark whose legs form a π. An iPhone shows it once you have added the app again.
- **Variables have new names.** `PI_MOBILE_MIC` and `PI_MOBILE_FFMPEG` are gone: use `PI_SPEECH_MIC` and `PI_SPEECH_FFMPEG`. All others start with `PILARK_` instead of `PI_MOBILE_`, such as `PILARK_TAILSCALE`.
- **Voice settings are no longer copied** from the older `"voice"` section of pi-mobile's `config.json`. They belong in `~/.pi/agent/pi-speech/config.json`. If you have used voice with pi-mobile 0.11.0, they are already there.
