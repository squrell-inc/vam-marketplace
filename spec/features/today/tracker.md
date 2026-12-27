# Today lane tracker (vam-marketplace)

Lane branch: `feat/today`, cut from `feat/agent-apps`. Design: [`design/today.md`](../../../design/today.md).

## Phase T0: a two-week trial

Spec: [`0-trial.md`](0-trial.md) (TD-R1 to TD-R39). Build plan page: https://claude.ai/artifact/We5dNfVKHNqGkszeJThPSp

| Wave | Builds | Requirements |
|---|---|---|
| 0 | `tests/squrell-pa/today.test.ts` and `today-app.ts`, failing first | all |
| 1 | the app in `squrell-today/app/` | R1 to R11, R34, R35 |
| 2 | `SKILLS.md`, listing 1.7.0, routines 1.0.1, `scripts/today-cost.ts` | R12 to R33, R36 to R39 |

One pull request into `feat/today` (#44), no CI. Plan approved by Roshan on 2026-12-26, with fixed item numbers.

### Readings the spec leaves open

- **Numbers.** An item keeps its number for its whole life, so "start 3" always means the same item.
- **Later** works on `todo` items only. The page shows no Later button on a started item.
- **Joined items** are one item: any of their numbers works, and a press changes all of them. They take
  the first of these states that one of them has: working, waiting, later, to do. So a mail that joins
  an item the person put off does not bring it back early. In the counts they are one, with one answer.
- **A `done` ticket comes back** only when the report gives a due day and it differs from the saved one.
  A report without a due day does not bring it back.
- **An update** keeps the old why, link and next step where the report left them empty. The due day is
  always taken from the report.
- **A `done` mail** also comes back when a report on a later day lists it again (Roshan, 2026-12-26).
- **Coming back** splits a joined item: only the reported one opens again.
- **Undo** lasts until something else changes the item. It works also when ten items of the source are
  open, so a source can hold a few more than ten for a while.
- **Shown** is noted when `sort` is pressed, once a day for each item, for the first seven `todo` items that have a
  next step. A joined item counts for the source that reported it.
- **Workdays and missed mornings** run from the first to the last morning that ran.
- **The assistant** may add an item with source `you` when the person asks for it in words.
- **A handed-over item** gets the title `Today item <number>: ...`, so its report closes the item.
- **A report with no `ITEM` line** counts as an update only when it is whole and holds nothing but its fixed
  lines. "Please reconnect" counts as failed.
- **A late report** of an earlier morning is saved too, and gets one line.
- **An open list question** leaves links out, and shortens the reason of the person's own items, so a full
  list fits 16 KiB. `one_item` gives one item in full.

### Checks

| Check | Result |
|---|---|
| `bun test tests` | 128 pass (#44) |
| VAM's own manifest, page and publish-rule check (VAM `ac27c6e6`), once | accepts the page with an empty, an ordinary and a full list |
| VAM's `vam-ask` with the skill's six questions | all answered, none cut, with a full list |
| `vam catalog validate --strict` on the listing's four artifacts | no error, no warning |
| the page at 1000 and 390 pixels wide | looked at |
| cost script against a real node, and everything marked Unproven in the spec | not run; needs the node |

### Known gaps, from the spec's own rules

- TD-R8: a joined pair closes together, so an answered mail also closes its ticket on the list.

### After the release

The five trial checks of the spec, on Roshan's node. Then ten workdays, and a short report.

## Trial feedback

- 2026-12-27, Roshan: an item must show its source, and be started and discussed in its own chat from the app.
  - Source: 1.7.1 gives mail items a link (TD-R40). A mail that Teams sent about a chat opens that mail, not the chat.
  - Start button: moved forward from T2, with its own spec. Requests from colleagues still wait for the trial.
- 2026-12-27, Roshan: apps look stacked. 1.7.1 gives Today two columns (TD-R10). Checked with the page checker and renderer of VAM v0.1.0-rc.10; not yet pressed on a real node.

## Start button (TD-R60 to R63)

The spec is in VAM, `spec/features/today/1-start-button.md`; this repo holds Today's part, on `feat/assistant` (1.11.0).

| Requirement | Proven by |
|---|---|
| TD-R60, R62 | "Start stands on each open item, and Continue on each started one" in `tests/squrell-pa/today.test.ts` |
| TD-R61, R62 | "begin only on the person's word"; what the model does is checked by hand on the node |
| TD-R63 | The README and the skill name v0.1.0-rc.11 |

- **A node older than rc.11 can still install it.** `requiresNode` ignores the `-rc` part, so it can't tell rc.10 from rc.11.
  There the page is refused, and the skill then says which VAM is needed and keeps the old app. Roshan accepted this on
  2026-12-28: only the team runs nodes, so older ones need no care.
- The app makes each chat's name (`chat_name`): at most 100 characters, without characters that can't be seen, because VAM
  switches the button off for any other name.
- The real page was drawn by VAM's own code and pressed in Squrell App, in Chromium with a made-up VAM. Not tried: a real
  model, a real node, the Mac app, a phone.
