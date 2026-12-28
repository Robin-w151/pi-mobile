# 02: Choose the icon

**Epic:** [0005 pi-mobile becomes Pigeon](README.md)
**Owner:** Human
**Status:** Todo
**Depends on:** 01
**Size:** XS — one decision, a few minutes

## User story
As the owner of Pigeon, I want to choose the icon myself, so that I like what I see on my phone every day. This unblocks story 03.

## Description
Only you can decide which icon you like.

### Runbook

#### Prerequisites
- [ ] Story 01 is done

#### Steps
1. **Open the overview**
   Open `docs/plans/0005-pigeon-rebrand/icons/overview.png` on the feature branch, best on your phone.
   **Expected:** three drafts beside today's icon, in several sizes.
2. **Look at the small sizes first**
   That is how you see it on the Home Screen and in notifications.
   **Expected:** you know which ones you recognise at once.
3. **Decide**
   Choose A, B or C, choose one with changes, ask for new drafts, or keep today's icon.
   **Expected:** one answer.

#### Verify
The choice is written under "Decision" below.

#### Rollback
Nothing changes in the app yet. You can choose again until story 07.

#### Hand back to Claude
- The letter, and any changes you want.

#### Troubleshooting
- **None of them fits** → say what bothers you. Claude draws new ones, and this story is repeated.
- **You prefer today's icon** → story 03 is dropped, and with it goal G6.

## Decision
- (filled in by the user)

## Acceptance criteria
- [ ] Given the drafts, when you have looked at them, then "Decision" names one icon.

## Technical notes
- Story 03 reads the decision.

## Out of scope
- Putting the icon into the app (story 03).
