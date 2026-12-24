---
"@robin-w151/pi-mobile": patch
---

Closing a session from the phone opens the next one as soon as its pi has quit. Before, the closed session stayed on screen for five seconds and said "Reconnecting…"; now it says "Closing…" while pi quits, and nothing more can be sent to it. If its pi turns out to be the last one on the computer and starts a new session instead, the phone says so.
