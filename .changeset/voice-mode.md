---
"@robin-w151/pi-mobile": patch
---

Small fixes around voice mode on the phone:

- Ending voice mode while it is still connecting now releases the microphone, and nothing connects afterwards.
- When the session you talk about stops, voice mode says so before it goes on with the next one.
- Switching session while voice mode counts down to an action you asked for now drops the countdown. Before, the answer went to the session you switched to.
- After you talk over pi in basic voice, its next answer is spoken again.
- A voice sample stops when you close its sheet, and the voice settings and pi's question follow what changes while they are open.
- Dictation can no longer start while voice mode has the microphone, and removing the last computer ends voice mode.
