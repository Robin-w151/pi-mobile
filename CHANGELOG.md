# @robin-w151/pilark

## 1.4.0

### Minor Changes

- 0fa0e4c: Mermaid diagrams are drawn in messages and in Markdown files, in the app's colours for light and dark. Tap one to see it in full size or to copy its code. A diagram that can't be drawn shows its code, as before.

### Patch Changes

- 153edb4: The phone keyboard's Enter key no longer looks like a send button while you write a message. It still adds a new line, and now shows the usual return arrow.
- 8f06627: The transcript and documents use more of a large screen: they are now up to 1000 px wide instead of 720 px. Sheets grow with them, up to 880 px instead of 640 px, and so do tables and code in a document's full width, up to 1400 px instead of 1100 px.

## 1.3.0

### Minor Changes

- 7684e78: **New session** asks on the phone whether to trust a folder when pi finds settings, extensions or skills for it. Before, pi asked only in its terminal, and the session never showed up on the phone. **Trust** is remembered for the folder, in the terminal too; **Trust once** and **Don't trust** apply to the new session only. Update Pilark on the computer and restart pi there to get the question.

### Patch Changes

- 7b28941: **New session** on the phone no longer fails when the shell in the new herdr tab takes a moment to start: Pilark waits up to 10 seconds for it. If the shell is still busy after that, for example because it asks for a passphrase, the phone tells you to look at the tab.

## 1.2.0

### Minor Changes

- eaffb20: Renaming a session, on the phone or with pi's `/name`, now also renames its herdr tab and agent. A rename replaces a tab label you set in herdr; a tab with several agents keeps its label. herdr's agent names allow only lowercase letters, digits, `-` and `_`, so "Bug hunt" becomes `bug-hunt` there, and an agent you named yourself keeps its name. Opening a named session names a tab and agent that have no name of their own. When you clear the name, the tab is called after the folder again.
  
  **New session** on the phone works in folders whose name herdr doesn't take for an agent, such as `My.Project`.

## 1.1.0

### Minor Changes

- 4234958: The phone no longer forgets a computer by itself when that computer refuses it, for example because a clock is wrong. It keeps the pairing and lets you choose **Try again** or **Unpair**.
  
  Pair from a picture of the QR code: choose **QR code from picture**, for example with a screenshot of an SSH session on the phone.
  
  The ⋯ menu shows the Pilark version at its end.

## 1.0.1

### Patch Changes

- 87fe81a: `npx @robin-w151/pilark` no longer downloads pi, which the command doesn't need. That makes it faster (55 MB instead of 318 MB), and also `/remote add`, which runs it on the new computer. Installing Pilark in pi stays the same.

## 1.0.0

### Major Changes

- a343b3e: pi-mobile is now **Pilark**: pi plus lark, a bird that sings while it flies. The app, the package `@robin-w151/pilark`, its command `pilark` and the repository have the new name. What it does stays the same. It doesn't work together with pi-mobile and doesn't move your data by itself, so switch all your computers and your phone.
  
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

### Patch Changes

- a343b3e: The transcript stays at its end while you type a message of several lines, and when the phone's keyboard opens. Before, the message box covered the last lines, and with a long message each key moved the transcript up, so that it stopped following what pi writes.

## 0.11.0

### Minor Changes

- b838ec1: Code blocks in the Markdown documents you open are coloured when they name their language after the fence, such as `python`, `ts` or `sh`. The document shows at once and the colours follow, without moving what you read or dropping what you selected. Blocks without a language stay plain, and so do those after the first 150,000 characters of code in a document. Messages in the chat look as before.
- b838ec1: Source code you open is coloured, in light and dark, for 29 languages such as TypeScript, Python, Go, Rust, HTML, CSS, YAML and SQL. The text shows at once and the colours follow, without moving what you read or dropping what you selected. Files of more than 150,000 characters, very dense ones such as minified code, and those with an unknown ending stay plain.
- b838ec1: You can open every text file pi wrote or edited, not only Markdown: source code, configuration, logs and plain text have **Open** on their row and are in **Files**. Source code scrolls sideways instead of wrapping, and you can cite, copy and download it like a Markdown document. Of a file over 500 KB you get the first 500 KB, also when it is one long line. Images, archives and other binary files are left out. Update pi-mobile on all your computers and restart pi there: an older pi lists only its Markdown files, and an older app shows source code as if it were Markdown.
- b838ec1: **Files** can be sorted by latest change, name or type (Markdown, code, text), and searched by name and folder once a session has five files. The phone remembers the sort. A plan no longer drops out of the list when pi changes many source files after it: it holds the newest 200 Markdown files and the newest 200 others. For that, update pi-mobile on the computer pi runs on and restart pi.

### Patch Changes

- b838ec1: **Documents** in the menu is now called **Files**, and the app says "file" instead of "document" everywhere, as source code and logs open there too. Computers with an older version still work, and the line between chat and file stays where you put it.
- b838ec1: Long documents scroll smoothly: a source file of 500 KB, or a Markdown document with thousands of paragraphs, no longer stutters while you scroll. You stay at the same line as before when you change tabs, move the divider or turn your phone.

## 0.10.0

### Minor Changes

- d24dc52: Cite now works in documents too, beside the chat and in the sheet on phones: select text and tap **Cite** to quote it at the end of your message. The quote names the file, so pi knows where it is from. Cite also shows when you select the last paragraph of a chat or a document with three clicks.
- d24dc52: On a window at least 1000 px wide, a document opens beside the chat instead of over it. You can read it while you scroll the chat, answer pi and write. ✕ or Escape closes it, and so does switching to another session. Phones and narrow windows keep the sheet.
- d24dc52: Several documents can be open beside the chat, in tabs. Each tab keeps your place and offers a newer version when you come back to it. ✕, Escape or a middle click closes one document, and **Close all documents** in ⋯ closes them all.
- d24dc52: A document beside the chat can take the whole window: choose **Full width** next to ✕, and **Show chat** or Escape to go back. Wide tables and code get more room, and you stay where you were in both. While the chat is hidden, a bar over the document says when pi asks something, when another session needs you, and when the connection is lost.
- d24dc52: You can move the line between the chat and a document beside it: drag it with the mouse, or by its grip with a finger, or use the arrow keys. A double click makes both the same width again. The position is remembered on this device, and you stay where you were reading in both.

### Patch Changes

- d24dc52: When you have scrolled up and pi asks something, the arrow down stays above the question instead of lying over it. On iPhones it also stays above the on-screen keyboard.
- d24dc52: Turning the phone or tablet, or resizing the window, keeps the chat where you were reading, also in the middle of a long paragraph. At its end it stays at the end, also while pi writes. The message box fits its text again too.
- d24dc52: Turning a tablet or resizing the window keeps your documents open: below 1000 px the one you read moves into the sheet, and once there is room again, it is back beside the chat with the other tabs, at the same place. While you write or dictate, no sheet opens over it, and the documents come back later.

## 0.9.1

### Patch Changes

- 9ca68b1: A computer's sheet lists its sessions by recent activity, the latest first, instead of in no particular order.
- 29158c7: The menu lists a session's actions in a new order: Web search, Documents, Rename session, Compact context, Reload transcript, Close session.

## 0.9.0

### Minor Changes

- a29c2a7: An open document has a **⋯** button with its actions: All documents, Copy to clipboard and, new, **Download file**, which saves the Markdown file on the phone. Contents stays beside it.

### Patch Changes

- ef405ec: An image or file you paste while editing one of your messages (**Edit and redo**) is attached to it, as in the message box. Text copied with a picture of itself, from Word or Excel say, is pasted as text in both. While an edit is being sent, it can't be changed any more.
- b6dd70c: Corners are consistent: the phone app now uses two corner radii, a small one for buttons, fields and other controls, and a larger one for sheets, cards, the message box and your messages. Buttons and switches between options that were pills have the small one too.

## 0.8.2

### Patch Changes

- 8bb0805: The New session sheet no longer opens the keyboard by itself: tap the folder or the first prompt to type.

## 0.8.1

### Patch Changes

- 05333d2: Closing a session from the session list brings you back to the list, with your search and scroll position kept, so you can close several in a row. A session you closed says "Closing…" there until it's gone. On a computer's last pi, which starts a new session instead, you go to that session. Renaming one keeps your place in the list too.
- d62bf50: The session list sorted by status shows the most recently active sessions first in each group; working sessions are ordered by when their run started, so they don't swap places while pi writes. When you close the session on screen, the app opens the first one in this order, so with only idle sessions left, the one that was active last.

## 0.8.0

### Minor Changes

- ac25f86: Turn pi's web search off and on from the phone: **⋯ → Web search**, for the session on screen, with any extension or MCP server that provides it. A search tool that isn't recognised can be named under `webSearchTools` in `config.json`.

## 0.7.1

### Patch Changes

- 68c94eb: When the phone reconnects, for example after you come back to the app, the conversation stays where you were reading instead of jumping to the end.

## 0.7.0

### Minor Changes

- fa83a70: Choose a default model for the sessions you start from the phone: tap the star beside a model in the model picker, and tap it again to clear it. The phone remembers it. Without one, or on a computer that can't use that model, a new session starts with the default from pi's own settings. Update pi-mobile on the computer too: the star only shows for computers that support it.

## 0.6.0

### Minor Changes

- eea7602: A new app icon: one line draws the π, looping at both corners, and changes colour along the way. If pi mobile is already on your Home Screen and keeps the old icon, remove it and add it again. On iPhone you then have to pair the Home Screen app again.
- 64e5e77: Tables in messages and documents are easier to read on a phone: columns keep a minimum width, a table wider than the screen scrolls sideways, and its header stays in view while you scroll past it (on iPhone from iOS 26).

### Patch Changes

- 3bec19b: Closing a session from the phone opens the next one as soon as its pi has quit. Before, the closed session stayed on screen for five seconds and said "Reconnecting…"; now it says "Closing…" while pi quits, and nothing more can be sent to it. If its pi turns out to be the last one on the computer and starts a new session instead, the phone says so.
- 972576b: A new session now comes first in the session list sorted by Recent. Before, it came last until its first message. A fork moves to the top too when you create it; a session you resume keeps its place.
- 6a451a6: When the connection to a computer drops while a session is loading, the phone keeps loading and reconnects. Sometimes it said "Could not load the session: Failed to fetch" instead.

## 0.5.2

### Patch Changes

- a43ac1d: Small fixes around your computers and notifications:
  
  - The sheet of a computer now follows it while open: it says when the computer goes offline, comes back or is removed.
  - An offered computer that is removed before you answer can no longer be added. Closing an offer without an answer no longer holds up the next one.
  - Removing a computer that can't be reached now says that it is only removed on this phone.
  - Turning on notifications asks for permission right in the tap, as iPhones require.
- a43ac1d: Small fixes around dictation on the phone:
  
  - When another app takes the microphone while you dictate, ✓ now keeps what you said until then. Before, it was lost.
  - A change you dictate to a draft is no longer lost when you keep the draft as text meanwhile: it becomes a dictation.
  - Tapping the mic twice while the phone still asks for the microphone no longer turns it on twice, and sending a message meanwhile keeps it off.
  - What you type while a dictation is being recognised is kept, and a message you send meanwhile no longer comes back with it.
  - ✕ on a draft that is still forming now says that it is in the message box.
  - Names are learned only from the message you dictated, no longer from the one after it.
- a43ac1d: Small fixes around your messages and documents:
  
  - The sheets that redo or edit one of your messages now say when its session is reconnecting or its computer can't be reached, instead of letting you send and fail. What you wrote stays.
  - A file you add to an edit right before sending goes with it, also while it is still being read.
  - Closing an edit while its file is still being read cancels it.
  - Citing text while a message is being sent no longer keeps the sent words in the message box.
  - On narrow screens, the text of an open document no longer jumps when the document is deleted.
  - Removing the last attachment with the keyboard keeps the focus next to it.
- a43ac1d: Small fixes around voice mode on the phone:
  
  - Ending voice mode while it is still connecting now releases the microphone, and nothing connects afterwards.
  - When the session you talk about stops, voice mode says so before it goes on with the next one.
  - Switching session while voice mode counts down to an action you asked for now drops the countdown. Before, the answer went to the session you switched to.
  - After you talk over pi in basic voice, its next answer is spoken again.
  - An action you asked for by name goes ahead after the countdown, also when the voice model asks for it too. Before, that could answer no.
  - Choosing Open mic during your turn in basic voice ends the turn. Before, basic voice heard nothing any more.
  - In basic voice, what you said to one session no longer goes to another one that you opened meanwhile.
  - A voice sample stops when you close its sheet, and the voice settings and pi's question follow what changes while they are open.
  - Dictation can no longer start while voice mode has the microphone, and removing the last computer ends voice mode.

## 0.5.1

### Patch Changes

- 7cb718c: With several computers, the header keeps naming the session's computer while pi works. Before, the name disappeared after a second.
- 7cb718c: A session that could not be loaded has a Try again button, and opening it again from the list loads it too. When revoking a device fails, the phone no longer says it worked. Confirming a Japanese, Chinese or Korean word with Enter no longer sends an unfinished answer to pi's question.
- 7cb718c: A failed step is open whenever you see it, also after you open its session again. Before, it was open only while you watched it fail. A session opened from its notification before the phone knew it now loads as soon as it is there, instead of leaving the other session's messages on screen. Loading earlier messages of a long session is faster.
- 7cb718c: An answer that arrives late, such as after renaming a session or choosing a model, no longer closes or replaces a sheet you opened meanwhile. Escape in the voice settings closes only the settings, and voice mode goes on.
- 7cb718c: What you open or select while pi writes stays that way when the message is finished, and a running tool you opened stays open when it ends. Before, both closed or lost the selection.
- 7cb718c: A question or a notice from pi that arrives while its session is still loading on the phone is no longer lost.
- 7cb718c: The menu, a session's rename and close sheet, the model picker and New session stay up to date while they are open. If their session ends or its computer goes offline, they say so and disable what wouldn't work. New session keeps the first prompt you typed when you choose another computer.
- 7cb718c: What you type into one of pi's questions stays when another question comes or goes. If you open another session while Send still waits for a file to be read, the message goes to the session you sent it in, not to the one you opened.

## 0.5.0

### Minor Changes

- 76336bc: The phone app is now the web app only, and pi-mobile is a package on GitHub Packages.
  
  **What stops working**
  
  - **The iPhone and Android apps are gone**, together with their push relay and direct Apple push. Open the address from `/remote` in your phone's browser, add it to your Home Screen and pair there. Browser notifications work as before, but voice stops when an iPhone locks.
  - **The package has a new name**, `@robin-w151/pi-mobile`. Remove the old install and run `pi install npm:@robin-w151/pi-mobile`. GitHub Packages asks for a token even to download; the README says how to set it up.
  - **A git checkout has no phone app until you build it**: run `npm install && npm run build`. Installing with `pi install git:…` no longer works, because pi doesn't run the build.
  
  **What stays**
  
  - The web app looks and works as before. Phones paired in the browser keep their pairing, settings and notifications.
  
  **What is fixed**
  
  - Behind a reverse proxy such as nginx, the app opens while pi isn't running, instead of showing "502 Bad Gateway".
