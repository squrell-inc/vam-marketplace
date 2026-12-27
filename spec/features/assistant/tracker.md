# Assistant lane tracker (vam-marketplace)

Lane branch: `feat/assistant`, cut from `main` on 2026-12-27; it holds Chores and ME2. It can't be released before Chores.

## Phase OA1: own sources and times

Spec: [`1-own-sources-and-times.md`](1-own-sources-and-times.md) (OA-R1 to OA-R34). Build plan page: https://claude.ai/artifact/MgstGhMjpW3D2xCBaGvM48

| Wave | Builds | Requirements |
|---|---|---|
| 0 | `tests/squrell-pa/sources.test.ts`, changes to `today.test.ts`, a list and a page made by the 1.7 app, failing first | all |
| 1 | the app in `squrell-today/app/` | R1 to R11 |
| 2 | `SKILLS.md` 1.1.0 and the listing, provisionally 1.11.0 | R12 to R33 |

One pull request into the lane, no CI. No model and no node was used.

### Checks

| Check | Result |
|---|---|
| `bun test tests` | 217 pass |
| VAM's own manifest and page check (VAM `643a390e`), once, with an empty, a 1.7, an ordinary and a full page | accepted; the 1.7 page draws |
| VAM's `vam-ask` with the skill's nine questions, on six full sources | all answered, none cut |
| `vam catalog validate --strict` | the same 20 warnings as before the phase, none from `squrell-pa` |
| the page at 390 and 700 pixels wide | looked at |
| the spec's five checks by hand | not run; they need a node and a real model |

### For the next change of the app (1.7.1, a new layout, a Start button)

The item rows, `begin`, item numbers and the `link` field are as in 1.7. The hand-off message now asks every source for a web link.

### Review

A separate read-only reviewer checked every requirement. It found gaps in the skill's steps: setting up again lost the list,
two tries could stall, a refused try was not told, and a lost agent's way out was missing when nothing started. All are fixed.

### Known gaps

- A change of sources within an hour after the app's update does not see a round that the 1.7 app started. Its reports would be lost.
- A source whose hand-off was refused or failed also counts as "asked and not reported" (OA-R20), so dropping it waits
  up to an hour after the round.
- A report that comes only after the next round began counts for that next round: its "not updated" note goes, and a
  change of sources is allowed although the new report is still out.
- Items closed because their source was dropped count as "Closed at the source before an answer".
- The skill's text grew from 16 KB to 24 KB. Each round reads it at the fire and, if it is no longer in the thread, at a report.

### At the release

Settle the version of Squrell PA (`marketplace.json`, `listing.test.ts`, `today.test.ts`). It waits for the end of the ten trial days and for Chores (OA-R34).
