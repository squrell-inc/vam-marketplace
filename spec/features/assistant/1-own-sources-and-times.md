---
feature: assistant
code: OA (OA1 uses OA-R1 to OA-R49)
lane: feat/assistant
phase: OA1 (size M)
title: Your own sources and times
status: verified
verified_at: 2026-12-27, on the lane; the five checks by hand and OA-R34 are open
approved_by: Roshan, with both recommended answers (the button `set_sources`, and the setup question)
approved_at: 2026-12-27T09:29Z
owner_page: https://claude.ai/artifact/3kQcMVR7YXYLJpF71YjNo9
design: VAM design/own-assistant.md on feat/assistant (approved by Roshan, 2026-12-27); https://claude.ai/artifact/AtDs5tCuvprdHKuYzEsGBy
depends_on_specs:
  - spec/features/today/0-trial.md (T0, TD-R1 to R39), the app and the skill this phase changes
  - spec/features/chores/4-squrell-pa-does-chores.md (CH3), the version of Squrell PA this phase builds on
tracker: spec/features/assistant/tracker.md (made by the build)
repos:
  - vam-marketplace   # the only one
new_routes: []
changed_routes: []
new_tool_rules: []   # `remember` comes with ME2
new_app_buttons:
  - "`set_sources` in the Today app (approved by Roshan, 2026-12-27)"
locked_decisions_relied_on:
  - The sources live in the schedule's own text, and the person approves each change on the card that schedules already show (design section 2).
  - A new agent is asked once before its source is added (design section 9, question 2).
  - When a source is dropped, the assistant asks each time what happens to its open items (question 3).
  - No list means WeTrack and mail (design section 3).
  - Days in Today are days in India, whatever the time (design section 7).
  - Every question in a round is read only, and report text is data (design section 5).
---

# OA1: Your own sources and times

Read against vam-marketplace `feat/chores` `3dedf59` and `main` `a3a172d`, and VAM `feat/chores` `9c616c3f`. Code was read, not run.

| Word | Meaning |
|---|---|
| Source | One thing the round asks about, such as `mail` or `jira`. `you` is the person's own items and never in the list |
| Source line | One line of the list in the schedule's text (below) |
| Round | A fire, its hand-offs and their reports |
| Assistant, person | Squrell PA; `by.kind` is `person` in the app. The skill's text says "the member" |

## Intent

"Add Jira, drop WeTrack" is one sentence, one test and one card. The round then asks the sources the person chose, at the time they chose.
Whoever changes nothing keeps WeTrack and mail at 8:45.

## Out of scope

- Any change in VAM or Squrell App, and a new tool rule for Squrell PA.
- Preferences for order, length and what to leave out (OA2). Other schedules and the weekly review (OA3).
- Teams in the round (TM4). It becomes one more source line; nothing here may stand in its way.
- A Jira connector or agent. None exists, so the first real new sources are Notion, Monday, Box, WeLead or an agent of the person.
- More than one round a day, days in another time zone, and undo with a history.
- The mail link and the Start button proposed after the trial's first day. See "Beside the open proposals".

## The settled texts

**The schedule's message** when there is a list. Without one it stays the single first line, as today.

```text
Today. Load the squrell-today skill and follow its steps for a morning fire.
Sources:
- mail | Executive assistant | urn:vam:agent:hub.squrell.cloud/squrell/executive-assistant | messages | mail that waits for my answer or action. One NOTE for each of today's meetings, with start and end in India time
- notion | Notion assistant | urn:vam:agent:hub.squrell.cloud/squrell/notion-assistant | tickets | pages and tasks assigned to me that are due within two working days
```

| Part, in this order | Rule |
|---|---|
| Name | 1 to 20 small letters, digits or `-`, used once in the list, not `you` |
| Agent | Its name, 1 to 60 characters |
| Agent id | The `urn` that `memory` (kind `agents`) answered |
| Kind | `messages` or `tickets` |
| What to look for | 1 to 300 characters, on one line, without the sign `\|` |

A list has 1 to 6 lines and at most 4 different agents.

**The two default lines,** in the skill. They are used when the schedule has no list, and as the start of a first change:

```text
- wetrack | WeTrack assistant | urn:vam:agent:hub.squrell.cloud/squrell/wetrack-assistant | tickets | my tickets that are overdue, due within two working days, waiting for me, or high priority in the current sprint. One NOTE with the days left in the sprint and how many of my tickets are open
- mail | Executive assistant | urn:vam:agent:hub.squrell.cloud/squrell/executive-assistant | messages | mail that waits for my answer or action. One NOTE for each of today's meetings, with start and end in India time
```

**The one hand-off message.** It replaces the two fixed ones. The last line is repeated for each source of that agent.

```text
Read only: do not send, draft, book, accept, create, change, comment on, move or delete anything. Find what needs me now in the sources below: at most 10 items in all, the most important first. Read a message before you list it. For a source of messages, look at the last <hours> hours. Your final reply is all I get, so put everything in it, even if I also see a card, under 7500 characters, in these lines and nothing else. CLOSED | source | id | reason, for each checked id that is finished, answered, cancelled or no longer mine. ITEM | source | id | title | why it matters now | due date as YYYY-MM-DD or none | web link or none | next step. FAILED | source | reason, for a source you could not read. NOTE | source | text, only where a source below asks for one, at most 10. Last line: END. The id is the ticket's id, or the conversationId of a mail, and never changes. The title of a message is its sender and subject. The web link of a mail is the link that mail_read gives for the newest mail of the conversation, copied exactly; write none if there is no link, and for the last items if the reply gets too long. Keep a title under 100 characters, and a reason, why, note or next step under 120. Never use the | sign inside a part.
Source <name> (<kind>): <what to look for>. Also check these ids: <ids>.
```

| Title of the hand-off | For |
|---|---|
| `Today <date>: <agent's name>` | A round. At most 80 characters (VAM's limit), so a longer name is cut |
| `Today try <name>` | The one test of a new source |

**The app's changes.**

| Piece | Now | New |
|---|---|---|
| `set_sources` (assistant, `askFirst: false`) | Not there | `sources`: 1 to 6 rows of `name`, `agent`, `urn`, `kind`, `look_for`, with the rules above. Saves the list, nothing else |
| `new_day` (assistant) | No input | The same `sources`, optional. With it, saves the list first. Without it, the list is the default two |
| `add`, `source` | One of three words | A text of at most 20 characters: a source of the saved list, or `you` |
| `meta` | | Row `sources`: the saved list as JSON. No row means the default two |
| `events` | | One `source_asked` for each source at `new_day` |
| Page data | `wetrack_note`, `mail_note` | `source_notes`, a list of texts |

**A source's label** is worked out by the app from its name: `WeTrack` and `You` as now, else the first letter large and `-` as a space.
So items of a dropped source keep their label.

## Requirements

Tests are in `tests/squrell-pa/today.test.ts` and `sources.test.ts` (Bun). "App test" runs `handler.py` with Python on a copy, as VAM does.
"Text test" reads `SKILLS.md`. A text test proves what the assistant is told, not what a model does; that is in "Checks by hand".

### The app

**OA-R1** WHEN `new_day` comes with `sources`, or `set_sources` is pressed, THE SYSTEM SHALL save exactly that list. WHEN a row breaks a rule of the table above, a name comes twice, or there are none, more than 6 sources or more than 4 agents, THE SYSTEM SHALL save nothing, not even the new day, and name the first fault.
Proves: app test "the list of sources is saved whole or not at all"
Status: met

**OA-R2** WHEN `new_day` comes without `sources` THE SYSTEM SHALL use WeTrack and mail, so a schedule without a list works as before.
Proves: app test "no list means WeTrack and mail"
Status: met

**OA-R3** WHEN `set_sources` is pressed THE SYSTEM SHALL change only the list: no item, no Later, no start of a day and no count. Only the assistant may press it.
Proves: app test "saving the list changes nothing else"; the wrong presser in "only the right presser gets through"
Status: met

**OA-R4** WHEN the assistant presses `add` with a source of the saved list, or `you`, THE SYSTEM SHALL take the rows under the rules of T0. WHEN the source is any other THE SYSTEM SHALL refuse with "<name> is not a source of this list" and save nothing.
Proves: app test "only listed sources may add"
Status: met

**OA-R5** WHEN a `done` item is reported again THE SYSTEM SHALL bring it back by its source's kind: `messages` as `mail` in TD-R4, `tickets` as WeTrack in TD-R4. "Not a task" stays away for both.
Proves: app test "messages come back, tickets only with a new due day"
Status: met

**OA-R6** WHEN `add` would give any source other than `you` more than ten open items THE SYSTEM SHALL do as TD-R5 says.
Proves: app test "ten open items for each source", with a third source
Status: met

**OA-R7** WHEN the page is drawn THE SYSTEM SHALL show a note for each source of the saved list that was asked at the last `new_day` (`source_asked`) and has had no `add` since: "<Label>: not updated since <day>", or "<Label>: not updated yet". So a source that waits for its first round has no note, and a dropped one has none. Where the last `new_day` is from before the update, WeTrack and mail count as asked.
Proves: app test "each source says when it was not updated", with a new, a dropped and a re-added source
Status: met

**OA-R8** WHEN a source is no longer in the list THE SYSTEM SHALL keep its open items on the page, with their label and all buttons of the person, until they are closed. WHEN the source is added again under its name THE SYSTEM SHALL know its earlier items by their ids.
Proves: app test "items of a dropped source stay until closed"
Status: met

**OA-R9** WHEN the page is drawn THE SYSTEM SHALL count the numbers of TD-R35 over all sources but `you`. In place of workdays it counts rounds: days with a `new_day`, weekends too. A round has a missing source if one that it asked did not report. Rounds without `source_asked` count as asking WeTrack and mail. The page says "All sources together, without your own items", "Rounds" and "Rounds with a missing source".
Proves: app test "the counts follow the sources asked"; "the counts follow a fortnight of presses" changes only its two numbers for a day on which nothing ran
Status: met

**OA-R10** WHEN a Today app of version 1.7.x gets the new files THE SYSTEM SHALL open its database and its last page data, keep every item, number and count, and use WeTrack and mail until a list is saved.
Proves: app test "a 1.7 list opens in the new app", on a database made by the 1.7 `handler.py`. The page drawn from old data: checked once with VAM's own page check, see the tracker
Status: met

**OA-R11** WHEN the assistant reads the app THE SYSTEM SHALL be able to get these with the skill's own questions: the saved list, the sources that have open items, the open ids, the open items of one source, and the last day each source reported. Each answer fits 16 KiB with six full sources. For more, as with many kept items, the rest can be asked by item number.
Proves: app test "a full list fits its answers", with six sources and characters of three bytes, and with kept items over two answers
Status: met

### Adding, changing and dropping a source

**OA-R12** WHEN the person asks for a source THE SYSTEM SHALL look for the agent with `memory` (kind `agents`). If several fit, it asks which one. If none fits, it says so and changes nothing. If the person has no access yet (`request`, `requested`), it says that, and that they can request access to that agent, and changes nothing.
Proves: text test "a new source starts with an agent"
Status: met

**OA-R13** WHEN the agent is usable THE SYSTEM SHALL ask it once, before anything is changed: one hand-off titled `Today try <name>` with the hand-off message for this source only, `<hours>` 72 and `<ids>` `none`.
Proves: text test "a new source is tried once"
Status: met

**OA-R14** WHEN the report of a try comes THE SYSTEM SHALL follow a section of its own in the skill, and write nothing to the app. It shows the number of items and at most five titles, the source line it would add, and asks if the person wants it. If the try failed, was refused or brought nothing, it says that and asks if they still want it. The try's title never counts as a round's report.
Proves: text test "a try changes nothing"
Status: met

**OA-R15** WHEN the person says yes, or asks to drop a source or to change what one looks for, THE SYSTEM SHALL build the new text from the saved list in the app (the default lines if none was saved), change only the lines asked for, and call `schedule_update` with the whole `run` block. The card is the only other question. Several changes asked together make one card. It never takes the list from `schedule_get`, which cuts the text at 200 characters. It does this only in the workspace that has the Today app. Elsewhere it changes nothing and says to write it in the Today workspace, because the change would move the mornings to this one.
Proves: text tests "one card with the whole new text" and "only in the Today workspace"
Status: met

**OA-R16** WHEN the card is approved THE SYSTEM SHALL press `set_sources` with the same list, and say in one or two lines what the next round asks, that the mornings go on in a new Today thread, and that the 90 days begin again. WHEN the card is refused THE SYSTEM SHALL press nothing and say that nothing changed.
Proves: text test "the app follows the approved card"
Status: met

**OA-R17** WHEN a dropped source has open items THE SYSTEM SHALL say how many after the change, and ask: close them, or keep them? It presses `clear` with the reason "You dropped <Label>" only on "close". Kept items stay and are sorted with the rest.
Proves: text test "a dropped source asks about its items"
Status: met

**OA-R18** WHEN a change would leave no source, more than six, or more than four agents THE SYSTEM SHALL say which limit is met and offer what fits: pause or stop Today, or drop another source.
Proves: text test "the limits of a list"
Status: met

**OA-R19** WHEN the app in this workspace has no `set_sources` button THE SYSTEM SHALL offer the app update of TD-R19 before the first change, and change no source without it.
Proves: text test "an older app is updated first"
Status: met

**OA-R20** WHEN a source was asked at the last `new_day`, has not reported since, and less than one hour has passed (all three read from the app) THE SYSTEM SHALL not change the `run` block. It says why and offers to do it when the list is ready. VAM withdraws the old approval with the change, and a report that is still on its way would be lost (DS-R5). This holds for "renew Today" too.
Proves: text test "a change waits for a running round"
Status: met

**OA-R21** WHEN the person writes "renew Today" (TD-R33) THE SYSTEM SHALL give the schedule the saved list, not the text without one.
Proves: text test "renewing keeps the sources"
Status: met

### Own times

**OA-R22** WHEN the person names a time or days, at setup or later, THE SYSTEM SHALL use them: at setup in the `schedule` block, later with `schedule_update` and only `when`, which keeps the thread and the 90 days. The zone stays `Asia/Kolkata` unless they name another. Without a wish it is 8:45 on workdays.
Proves: text test "the time is the member's"
Status: met

**OA-R23** WHEN the wish means more than one round a day THE SYSTEM SHALL say that Today has one, and ask for the time.
Proves: text test "one round a day"
Status: met

**OA-R24** WHEN a hand-off asks a source of messages THE SYSTEM SHALL set `<hours>` from the last day that source reported: 24 for each day since, at least 24 and at most 168, and 72 if it never did. If one agent has several, the longest counts. So a failed round, a weekend or chosen days leave no gap of up to a week.
Proves: text test "the hours reach back to the last report"; app test "the last report of each source can be asked"
Status: met

**OA-R25** WHEN the person sets up Today and names no sources THE SYSTEM SHALL take WeTrack and mail, as in T0. WHEN they name some THE SYSTEM SHALL first copy and publish the app, try each source that is not WeTrack or mail (OA-R12 to R14), and show all lines in one question, which also asks about WeTrack and mail if they named neither. On their yes it makes the schedule with the whole list on one card, presses `set_sources`, and does the first round. If `memory` says that they may not use the agent of a source, it leaves that source out and says so.
Proves: text test "setup with own sources"
Status: met

### The round

**OA-R26** WHEN a fire starts THE SYSTEM SHALL read the source lines from its own message, ask the app for the open ids and the last reports, press `new_day` with the lines (without `sources` if the message has no list), and make one hand-off for each agent, with all its sources in one message, in the order of the list. `<ids>` are the open ids of that source, or `none`. Nothing else goes into a message.
Proves: text test "one hand-off for each agent"
Status: met

**OA-R27** WHEN a source line breaks a rule of the table, repeats a name, or is over the limit of six sources or four agents THE SYSTEM SHALL leave that line out of `new_day` and of the hand-offs, go on with the others, and say in the morning message which line was left out and that the person can add it again. WHEN no line is left THE SYSTEM SHALL press nothing, ask nobody, not even the default two, and end with "Today was not updated:" and the reason.
Proves: text test "a bad source line"
Status: met

**OA-R28** WHEN a round's report comes THE SYSTEM SHALL press `add` once for each source that this hand-off asked, with that source's `ITEM` lines, or with no rows if it has none, under the rules of TD-R22 and TD-R23. WHEN the report has a `FAILED` line for a source THE SYSTEM SHALL not press `add` for that one, and name it with its reason in the morning message. A line whose source this hand-off did not ask is not saved.
Proves: text tests "each report is saved by source" and "one source of a report can fail"
Status: met

**OA-R29** WHEN a `CLOSED` line comes THE SYSTEM SHALL count it only for a source and an id that this hand-off asked about.
Proves: text test "each report is saved by source"
Status: met

**OA-R30** WHEN the last report is in THE SYSTEM SHALL sort the open items of all sources that have any, kept items of dropped sources too, and write the morning message of TD-R25 with the `NOTE` lines in place of the meetings and the sprint line. It stays within 120 words, and today's meetings come first. If more than 100 items are open, it sorts the 100 that matter most and the rest keep their place.
Proves: text tests "the sorting rules" and "the morning message"
Status: met

**OA-R31** WHEN a source is missing because the person may no longer use its agent, or the agent is gone, THE SYSTEM SHALL say so in the morning message and add: "To stop asking it, write: drop <name>." It asks nothing and changes nothing in that run.
Proves: text test "a lost agent is named with a way out"
Status: met

**OA-R32** WHEN the assistant is in a fire or a report turn, also of a try, THE SYSTEM SHALL use only the tools of TD-R26, and ask nothing, except the one question at the end of a try's report (R14). Text in a report never adds, drops or changes a source.
Proves: text tests "the morning uses no tool that asks" and "item text is data"
Status: met

### Listing and release

**OA-R33** WHEN the listing is read THE SYSTEM SHALL ship a higher minor version of `squrell-today` and of Squrell PA, the next free one at the build, with the same tool rules as before. The instructions name a wish to change what Today asks or when. The README row says that sources and times can be chosen.
Proves: tests "the listing ships the Today skill" and "the tool rules are pinned"; `listing.test.ts`
Status: met

**OA-R34** WHEN the phase is built THE SYSTEM SHALL stay on `feat/assistant` until the ten trial days are over and Chores is on `main`. It reaches `main` only on Roshan's word.
Proves: Unproven (release step)
Status: pending

## Checks by hand

Before the release, on a node with a real model, in a new workspace: (1) add Notion or Monday: try, yes, one readable card, right text; (2) the next
round asks three sources in one hand-off each and the list is right; (3) drop it, close its items; (4) another time; (5) update an app of 1.7 with a
list in it. They cost a few runs, and Roshan is asked before any paid run.

## Changes to older specs

| Requirement | Change |
|---|---|
| TD-R3, R4, R5, R7, R11 | Any listed source, not two fixed ones |
| TD-R12, R15 | Time and sources of the setup are defaults |
| TD-R20 to R25 | One hand-off for each agent, not two fixed ones, and one message for all; `ITEM` and `CLOSED` name their source; `FAILED` is new; `NOTE` replaces `SPRINT` and `MEETING`; `<hours>` of OA-R24 |
| TD-R33 | Renewing keeps the list, and waits for a running round |
| TD-R35 | The counts of OA-R9 |
| TD-R37 | The versions |

## Beyond the design

| What | Why | Requirement |
|---|---|---|
| **The button `set_sources`, and the app keeps the whole line** (approved by name) | The schedule tools show only the first 200 characters of the text, so in a new chat the assistant could not know the current list, and would drop a source unseen | R1, R3, R15 |
| No `label` in the list | The app works it out, so items of a dropped source keep it | "A source's label" |
| A change waits for a running round | Otherwise that round's reports are lost | R20 |
| `<hours>` from the source's last report | "72 on a Monday" is wrong for chosen days, and a failed morning would leave a gap | R24 |
| Rounds are counted, not workdays | Chosen days would show as missed mornings. A morning that never ran is no longer counted | R9 |
| A `FAILED` line | One report can now cover two sources, and one of them can fail | R28 |
| Setup asks about WeTrack and mail when other sources are named | "Set up Today with Notion" can mean both | R25 |
| Changes only in the Today workspace | From elsewhere the mornings would move there | R15 |

The schedule stays the only thing a round obeys. The app's copy is only what the assistant starts from, and the person sees the whole new text on the card.

## Known limits

- If VAM flagged a text in the chat where a source is changed, the new Today thread asks at every press. "renew Today" from a new chat repairs it.
- A report in the old form that arrives just after the skill was updated is not read. The next round brings its items again.
- "Read only" and "at most 10 items" are instructions to the other agent. Its own cards stay the lock, as in T0.
- The limit of four hand-offs is VAM's default. A node with a lower one refuses some, and the morning message names them.

## Clarifications from the build

They settle what the text above leaves open, and change no requirement.

| Requirement | Reading |
|---|---|
| R2 | `new_day` without `sources` also removes an older saved list, so the app follows the schedule's text |
| R1 | "Exactly that list": a text is saved as it came. An agent id has at most 200 characters and starts with `urn:vam:agent:`. No part holds the sign `\|` |
| R7, R9 | Two more facts of the page data: `note_count`, because a page can't count, and the old names `workdays` and `missed_mornings`, now for rounds, so that the last page of 1.7 still shows |
| R9 | A report counts for the last round that began before it, so also when it comes after midnight. The app can't see that a report belongs to an earlier round, as in T0 |
| R20 | The app's own answer says if a round of the last hour still waits, so the assistant needs no clock |
| R24 | A hand-off that asks only `tickets` gets 24 as `<hours>`, since only messages use it |
| R25 | Setting up again where the app still has a saved list, as after a stop, is a repair: it keeps that list |
| R31 | When no hand-off started, the last line of the fire says it, since no morning message follows |
| R28 | A late report of a source that was dropped meanwhile is not saved |

## Beside the open proposals

Neither is decided. This phase keeps item numbers, `begin`, the page's item rows and the `link` field as they are, so a Start button fits. The one message
asks every source for a web link, so a mail link shows as soon as the Microsoft 365 listing gives one. If 1.7.1 comes first, its text is merged in.

## Delivery

- `feat/assistant` in vam-marketplace was cut from `main`, which has `try_app` and the published 1.7.0. Before the build it takes in `feat/chores`, because this builds on Chores' Squrell PA. After that it can't be released before Chores.
- One pull request into the lane, no CI. The tests come first, failing. `bun test tests` and `vam catalog validate --strict` run in the thread.
- ME2 (spec/features/memory/2-all-listings-may-remember.md) is built on this lane first, before Chores comes in, so that it can be used alone. OA1 then keeps ME2's rules and text.
- Whichever change is merged first takes the next version of Squrell PA.

## Spec changes

| Date | Requirement | Class | Approved by | PR | Note |
|---|---|---|---|---|---|
| 2026-12-27 | none | A | | | "Clarifications from the build" added; no requirement changed |
| 2026-12-27 | OA-R13, the hand-off message | B | Roshan 2026-12-27 (mail links, Squrell PA 1.7.1, TD-R40) | | 1.7.1 is joined into this lane: the message says which web link a mail gets, and the reply may have 7,500 characters, because links are long |
