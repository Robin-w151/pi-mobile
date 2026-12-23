# @robin-w151/pi-mobile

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
