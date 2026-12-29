# 04: New icon

**Epic:** [0005 pi-mobile becomes Pilark](README.md)
**Owner:** Claude
**Status:** Done
**Depends on:** –
**Size:** M — little code, but the design is open and may take a few rounds

## User story
As a user, I want an icon that belongs to Pilark, so that I recognise the new app on my Home Screen.

## Description
The icon before was a π drawn in one looping line, with a colour gradient on a dark blue tile. Pilark gets a new one.

1. **Drafts.** Draw at least three that clearly differ, for example:
   - a lark whose shape contains a π
   - a singing lark, with its song as lines, which fits the voice mode
   - a π whose bar turns into wings
2. **Compare.** Show them to the user in one picture, next to today's icon: large, at Home Screen size, and at 16 px as in a browser tab, on a light and a dark background, with iOS's rounded corners. Say which one you recommend, and why.
3. **Choice.** The user picks one or asks for changes. This takes a reply and no work on their side, so it isn't a story of its own. **Don't put an icon into the app before that.**
4. **Build it in.** Only the chosen icon goes into the repository, not the other drafts.

**Chosen:** a lark whose body and legs form a π, in one piece, with a gradient from turquoise at the tail to pink at the beak, and a foot in each of these colours. The tile stays dark blue.

It has to be there before the release: an iPhone keeps the icon an app was added with, and adding it again means pairing again.

## Acceptance criteria
- [x] Given at least three drafts, when the user has seen them beside today's icon, then they have chosen one.
- [x] Given the chosen icon at 16 px, 60 px and 180 px, then its shape is still recognisable, on light and dark backgrounds.
- [x] Given Android's round mask, then nothing important is cut off: it stays in the inner circle with a radius of 40 % of the icon's width.
- [x] Given the PNGs, then they are full squares without transparency, because iOS fills transparent corners with black.
- [x] Given `npm run icons`, when it runs, then `icon.svg` and the three PNGs are made from `test/ui/icon.mjs`, and a second run changes nothing.
- [x] Given the icon, then it can't be mistaken for the ones of pi, Lark or Twitter.

## Technical notes
- `test/ui/icon.mjs` draws the SVG, and `test/ui/icons.mjs` writes `web/static/icon.svg`, `apple-touch-icon.png` (180 px), `icon-192.png` and `icon-512.png`. It needs `CHROME=`.
- `icons.mjs` removes the rounded corners through the tile's `rx`, so the tile has to stay the first element with one.
- File names stay, so `app.html`, `manifest.json` and `sw.js` (the picture in notifications) need no change. If the tile's colour changes, check that it still goes with `theme_color` and `background_color`.
- Every phone downloads the icons with the app: keep the four files together under 100 KB. They have about 85 KB.
- No changeset of its own: the icon was built before story 02, while the package still had its old name. The changeset of story 02 mentions it.
- Compared with the logos of pi, Twitter, Swift and Duolingo. Lark's was compared from memory only.

## Testing
- `npm test`: `snapshot`, `pack` and `sw` check that the icons are there and served as PNGs.
- Look at each PNG, and at `icon-512.png` under a round mask.

## Out of scope
- Colours and layout inside the app.
- Adding the app to the Home Screen again (story 07).
