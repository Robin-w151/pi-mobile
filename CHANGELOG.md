# @robin-w151/pi-mobile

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
