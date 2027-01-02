# Rehearsal: ResolveAI agent walkthrough

## PLAN

**Placement.** Full-width section directly under the landing hero, replacing the Stageshow bento. The page ground is warm paper (`#f6f5f2`). The stage is the shot: no plate behind the window.

**Wide design.** 1040 × 700. One inbox window (sidebar, conversation list, thread, sources) inset a 24px gutter from the top and left, running off the bottom. Chapter 5 adds a customer chat satellite inside the lower-right of the stage.

**Compact design (358).** A redesign, not a squeeze: thread and draft only, no sidebar or conversation list, taps instead of a cursor. The customer satellite sits on the lower edge of the card.

**Gold copied.** Layout from `linear` (wide window). Motion from `hero-demo` (cursor beats), `ai-chat` (Thinking, Stream with height, sources last), `messages` (receipt to Read), `choreography` (content changing in place).

**Story.** How it feels to use ResolveAI as an agent. Five chapters, each a short motion beat, then a “your turn” pause on a real control inside the faux UI.

| Chapter | Focal object | Action | Payoff | Your turn |
| --- | --- | --- | --- | --- |
| 1 Arrive | New conversation row | Row slides in, unread badge | Inbox has a new billing question | Click the conversation |
| 2 Draft | Suggested-reply card | Thinking, source lights, Stream, chips, 92% | Grounded draft waiting for review | Click Generate AI Draft |
| 3 Cite | Citation [1] and the source passage | Synchronized highlight + connector | The answer is tied to a document | Click [1] |
| 4 Edit | Draft sentence | Phrase changes to a friendlier line | Edit saved so future drafts learn tone | Click Edit |
| 5 Send | Approve and send | Reply lands, receipt Read, customer chat, Open → Resolved | Resolved in 40 seconds. A human approved every word. | Click Approve and send |

**Left out.** Reject flow, evals, learning dashboard, live API calls, other inbox queues, sparkles, purple.

**Real-string budget.** The customer line, the control the story is about, the draft, the source title, and status words. Other nav items and conversation rows are bars.

**Interaction.** Default interactive. Watch it play chains chapters with the scripted cursor. Idle ~6s at a your-turn moment auto-advances. Stage pauses and resets offscreen. Replay remounts with a key. Reduced motion shows settled chapter frames; clicks still advance.

## Gold
Copied structure from `linear`, `hero-demo`, `ai-chat`, `messages`, `choreography`. Changed look, chrome, and story to the ResolveAI inbox.

## Beats
1 arrive … 2 draft … 3 cite … 4 edit … 5 send … payoff. Replay is the reset.

## Captured
- Wide watch loop at 1280: `/opt/cursor/artifacts/film/watch-dev-1280.png`
- Compact watch loop at 390: `/opt/cursor/artifacts/film/watch-dev-390b.png`
- Chapter payoffs: `chapter1_wide.png` … `chapter5_compact.png`
- Click-through videos: `walkthrough_desktop_clickthrough.webm`, `walkthrough_mobile_clickthrough.webm`

## Gate
Wide (`?play=watch`, 1280):

```
rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)
```

Compact (`?play=watch`, 390):

```
rehearsal passed (necessary, not sufficient: references/verify.md and the fresh eye in review.md still stand)
```

Both runs exited 2 because film coverage was inconclusive (sampling gaps on the Next dev server). The never-intentional table was clear.

Film was run from a local copy of `film-checks.mjs` that treats Next’s bundled `stageshow_kit` CSS chunk as kit CSS. Without that, the detector flags the kit’s own bubble rules as example overrides.

## Film
- Window bar uneven inset → added a 39px toolbar balance so left and right insets match.
- Empty nav and sources → more filler bars running down the pane.
- Satellite words cut by the crop → satellite kept inside the stage gutter.
- Compact desktop-window shape → compact uses a product panel, not a macOS window.

## Review
Fresh-eye notes from the payoff stills:
- Compact chapter 1 still has empty space under the tap target. The later chapters fill the card.
- The customer satellite repeats the sent reply. It is the customer-side payoff.
- Queue filler rows are quieter than the gold inbox examples, which is intentional so the new conversation stays the subject.

## Assumptions
- Product label is “Generate AI Draft”.
- Model chip uses the brief’s “Fast model, high retrieval confidence”.
- Vendored kit stays at Stageshow 1.1.1 with the existing host TypeScript patches.

## Unresolved
- Film coverage on this VM stays inconclusive because of sampling gaps, even when `--gate` prints `rehearsal passed`.

## Not checked
- `--reduced --gate` did not find a `.ss-stage` because reduced motion renders settled frames outside Stage.
- Live pacing on a physical phone.
- Impeccable critique/polish CLI after install; the installer wrote project skill files that are not part of this change.
- Dark theme (the product is one light room).
