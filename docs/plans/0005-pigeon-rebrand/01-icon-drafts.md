# 01: Icon drafts

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Claude
**Status:** Todo
**Depends on:** –
**Size:** S — a few drawings and one overview; taste is the uncertain part

## User story
As the owner of Pigeon, I want a few finished-looking icons to compare, so that I can choose one without imagining the result.

## Description
Draw three drafts as SVG, each clearly different:

- **A: π as a pigeon.** Today's π line, changed so that it also reads as a bird.
- **B: a pigeon in one line**, in the style of today's icon: one stroke with the colour running along it.
- **C: a simple, filled pigeon** that stays clear at the smallest size.

All keep today's tile and colours (`TILE` and `COLOURS` in `test/ui/icon.mjs`), so the app stays recognisable. No letters except the π, and nothing traced from another logo.

Put them side by side in one overview picture, with today's icon for comparison: at 180, 60 and 32 px, on a light and a dark background, with rounded corners as on a Home Screen, and cut to a circle as some Android launchers do.

## Acceptance criteria
- [ ] Given the epic's folder, then `icons/a.svg`, `b.svg`, `c.svg` and `icons/overview.png` are there.
- [ ] Given the overview, then every draft can be recognised as a bird at 60 px; where one can't at 32 px, the notes say so.
- [ ] Given a circle with a radius of 40 % of the icon's width, then nothing important is outside it: that is the safe zone of a maskable icon.
- [ ] Given the notes in this story, then each draft has one line on its strength and one on its weakness, and one is recommended.

## Technical notes
- `docs/plans/0005-pigeon-rebrand/icons/`. It isn't packed: `files` in `package.json` doesn't list `docs`.
- SVG has no gradient along a path. `icon.mjs` cuts the line into pieces instead; do the same.
- Render with Chrome, as `test/ui/icons.mjs` does.

## Testing
- Look at the overview in both themes.

## Out of scope
- Changing the app's icon (story 03).
