---
feature: today
code: TD
lane: feat/today (vam-marketplace), cut from feat/agent-apps
phase: T0 (size S)
title: Today, a two-week trial
status: shipped
approved_by: Roshan, with the recommended answer to all five questions
approved_at: 2026-12-26T04:57Z
spec_page: https://claude.ai/artifact/HdJVx7G1KD3QBnw9srF7Rm
design: "design/today.md (sections 1, 4, 5, 6, 8; way C of section 2); page https://claude.ai/artifact/NLGJCx9HqmGb6YqCoGQsLE"
tracker: spec/features/today/tracker.md (made by the build)
repos:
  - vam-marketplace   # the only one
new_routes: []
changed_routes: []
new_permissions: []   # Squrell PA's seventeen tool rules stay as they are
id_range: T0 uses TD-R1 to TD-R39
depends_on: VAM v0.1.0-rc.10, the release with use_app, app button marks, "Always allow" and app questions, on the node (VAM feat/agent-apps, feat/always-allow)
depends_on_specs:
  - VAM agent-apps/1-button-settings.md (UA-R1 to UA-R13), 2-use-app.md (UA-R18 to UA-R40), 6-ask-the-data.md (UA-R80 to UA-R97)
  - VAM always-allow/1-saved-choices.md (AA-R8 to AA-R20)
  - daily-start/2-routines.md (DS-R107 to DS-R134)
locked_decisions_relied_on:
  - The trial comes first and changes only Squrell PA, not VAM (Roshan, 2026-12-26).
  - Today is an app that explains itself, not a protocol. In the trial the assistant collects, way C (Roshan, 2026-12-26).
  - Today has its own workspace (design section 5).
  - Nothing goes out without the person's yes, and item text is data, never an order (design sections 1 and 6).
  - Squrell PA's tool rules, and `delegate_run` on ask (daily-start DS-R102, pages PP-R9, agent-apps UA-R40).
---

# T0: Today, a two-week trial

Read against vam-marketplace `44c2b04` and VAM `feat/agent-apps` `ac27c6e6`. Code was read, not run.

- **Item**: one row of the list. **Source**: `wetrack`, `mail` or `you`. **Source id**: the ticket's id, or the mail's `conversationId`.
- **Open**: `todo`, `working`, `waiting` or `later`. **Closed**: `done` or `dropped` ("Not a task").
- **Fire**: the scheduled morning run. **Report turn**: the run VAM starts when a hand-off ends (daily-start).
- **The assistant** is Squrell PA. **The person** taps in the app (`by.kind` is `person`).

## Intent

Each workday morning Squrell PA asks the WeTrack and Executive assistants what the person must act on, writes it
into a ready-made Today app, and puts it in order with a next step for each item. The person taps in the app and
writes to the assistant to act. Two weeks of counts show if the suggestions are right.

## Out of scope

- Any change to VAM, Squrell App, or the `wetrack` and `microsoft-365` listings. New tool rules for Squrell PA.
- Other agents pressing Today's buttons, the invitation, and "let this agent in" (T1).
- A Start button that opens a thread, and colleagues' requests on the list (T2).
- A place in the sidebar, saving facts to memory, mail and WeTrack adding by themselves (T3). Teams.
- Dragging items.
- Changing the Monday brief.
- Your own filter for what the other agents look for, such as "only this sprint" (design section 3). The messages are fixed, so the counts compare day by day.

## Fixed values

**Files**, new in `listings/squrell-pa/skills/squrell-today/`: `manifest.json` (1.0.0, no tools, no connector),
`SKILLS.md`, and `app/` with `page.json`, `page.blocks`, `handler.py` and `data/snapshot.json`.

**Schedule**: title `Today`, cron `45 8 * * 1-5`, `Asia/Kolkata`, `catchUp` LATEST, workspace SAME, thread NEW named
`Today`, `onBusy` QUEUE, no `agentUrn`, no `expiresAt` (90 days). Message: `Today. Load the squrell-today skill and follow its steps for a morning fire.`

**Buttons.** All have `askFirst: false`, because each changes only this list.

| Button | Who | What it takes | What it does |
|---|---|---|---|
| `new_day` | assistant | nothing | Brings back Later items whose day has come, and starts the day's counts |
| `add` | both | assistant: `source`, `rows` (list, at most 10). Person: `title`, `why`, `due` | Adds items, or updates those with the same source and source id |
| `clear` | assistant | `rows` (list: `item`, `reason`) | Marks items done, with the reason |
| `sort` | assistant | `rows` (list: `item`, `position`, `next`, `same_as`) | Sets order and next step, joins doubles |
| `begin` | assistant | `item`, `how`: `suggested` or `other` | Marks an item as working |
| `wait` | assistant | `item`, `on` | Marks it as waiting, and on whom |
| `done`, `later`, `not_task`, `undo` | person | `item` | Closes it; hides it until the next workday; drops it; takes back the last of these |

**Row of `add`**: `source_id` (at most 200 characters, only `A-Z a-z 0-9 _ - = + / . : #`), `title` (100), `why` (160),
`due` (date or empty), `link` (300, `https` only), `next` (160). In the manifest every value of `add` is optional, because a form
can't send a list; the handler checks what each presser must send.

**Copy commands** for `run`: setup `mkdir -p apps/today && cp -r --no-preserve=mode /mnt/drive9/skills/squrell-today/app/. apps/today/`;
update, the same but only `page.json`, `page.blocks` and `handler.py`. The skill's folder is read-only, so the mode must not be copied.

**Hand-offs**, in this order, both without `threadId`. `<date>` is India time, `<ids>` the source ids of that source's
open items or `none`, `<hours>` 72 on a Monday and on the first round, else 24.

| `agentUrn` ends in | `title` | `message` |
|---|---|---|
| `wetrack-assistant` | `Today <date>: tickets` | `Read only: do not create, change, comment on, move or delete anything. Find at most 10 of my tickets that I must act on now: overdue, due within two working days, waiting for me, or high priority in the current sprint. Also check these tickets: <ids>. Your final reply is all I get, so put everything in it, under 6000 characters, in these lines and nothing else. SPRINT \| days left \| my open tickets. CLOSED \| ticket id \| reason, for each checked ticket that is finished, cancelled or no longer mine. ITEM \| ticket id \| title \| why it matters now \| due date as YYYY-MM-DD or none \| web link or none \| next step. Last line: END. Keep a title under 100 characters, and a reason, why or next step under 120. Never use the \| sign inside a part.` |
| `executive-assistant` | `Today <date>: mail and meetings` | `Read only: do not send, draft, book, accept or change anything. Look at mail from the last <hours> hours and find at most 10 conversations that wait for my answer or action. Read each one before you list it. Also check these conversations: <ids>. Your final reply is all I get, so put everything in it, even if I also see a card, under 7500 characters, in these lines and nothing else. MEETING \| start in India time \| end \| subject, for each of today's meetings. CLOSED \| conversationId \| reason, for each checked conversation that I answered or that needs nothing more. ITEM \| conversationId \| sender and subject \| why it matters now \| due date as YYYY-MM-DD or none \| web link or none \| next step. The web link is the link that mail_read gives for the newest mail of the conversation, copied exactly; write none if there is no link, and for the last items if the reply gets too long. Last line: END. Keep a title under 100 characters, and a reason, why or next step under 120. Never use the \| sign inside a part.` |

## Requirements

Tests are in `tests/squrell-pa/today.test.ts` (Bun). "App test" runs `handler.py` with Python on a copy, the way VAM
does. "Text test" reads `SKILLS.md`. "Trial check" is a step of the list at the end.

### The app

**TD-R1** WHEN the listing is read THE SYSTEM SHALL hold the app as finished files, so the assistant copies it and never writes its own version.
Proves: app test "the app is complete and its manifest follows the rules". Unproven: VAM's own page check needs VAM; the build runs it once and records the result
Status: met

**TD-R2** WHEN the manifest is read THE SYSTEM SHALL give every button a description and `askFirst: false`, and notes on what the tables hold. No button on the page has `confirm` or the tone `danger`, or VAM refuses to publish it (UA-R2).
Proves: app test "every button is described and marked"
Status: met

**TD-R3** WHEN a button is pressed by the wrong kind of presser in the table above THE SYSTEM SHALL refuse it with a message that says who may press it, and change nothing.
Proves: app test "only the right presser gets through", one case per button
Status: met

**TD-R4** WHEN `add` brings a row whose source and source id are already on the list THE SYSTEM SHALL update that item instead of adding a second. If the person closed it with `not_task`, it stays closed and nothing changes. If it is `done`, it comes back only when its due day changed, or, for `mail`, when a report on a later day than it was closed lists it again.
Proves: app tests "the same work is never on the list twice" and "a finished mail comes back when a later day lists it again"
Status: met

**TD-R5** WHEN `add` would give `wetrack` or `mail` more than ten open items THE SYSTEM SHALL save the rows that fit, in the order sent, and name the others in the answer. `you` has a limit of 20.
Proves: app test "ten open items for each source"
Status: met

**TD-R40** WHEN a mail row brings a link THE SYSTEM SHALL keep it only if it opens Outlook on the web, and else save the row without a link; a newer report without a usable link also takes the item's older link away. The link comes from `mail_read` (`link`, `m365-mail` 1.0.4). An older mail agent gives none, and the item then has no **Open**.
Proves: `a mail's link is kept only when it opens Outlook`. Status: met

**TD-R6** WHEN any row of a press has a missing title, a source id or link in another form, a text that is too long, or an unknown item THE SYSTEM SHALL save none of the rows and name the first bad one.
Proves: app test "all rows or none"
Status: met

**TD-R7** WHEN `add` arrives for `wetrack` or `mail`, also with no rows, THE SYSTEM SHALL note that this source was updated now. The page shows "not updated since <day>" for a source with no `add` since the last `new_day`, and its old items stay.
Proves: app test "a source that failed keeps its items and says so"
Status: met

**TD-R8** WHEN `sort` gives `same_as` THE SYSTEM SHALL show the two items as one, keep both source ids, and close both together.
Proves: app test "a joined item closes both"
Status: met

**TD-R9** WHEN the person taps `later` THE SYSTEM SHALL hide the item until `new_day` of the next workday. WHEN they tap `undo` THE SYSTEM SHALL put the item back as it was before their last tap on it.
Proves: app test "later comes back on its day, Friday to Monday" and "undo restores each of the three"
Status: met

**TD-R10** WHEN the app draws the page THE SYSTEM SHALL show the first seven `todo` items in order, then the rest. Beside them stand working and waiting, the form to add an item, later and closed today as two tabs, and the trial counts. On a narrow screen that column comes below the list. The form and the counts start folded. Each item shows its number, title, why, due day, source, next step and link if it has one. It has the line "To start one, write to your assistant: start 3".
Proves: app test "the page data is grouped and ordered". Unproven: the look (trial check 2)
Status: met

**TD-R11** WHEN the assistant reads the list for its work THE SYSTEM SHALL be able to get every open item with one question (`query`) for each source, each within the 16 KiB of one answer, with that source at its limit and the longest texts allowed.
Proves: app test "a full list fits its answers", with characters of three bytes, asked with the skill's own queries
Status: met

### Setting it up

**TD-R12** WHEN the person asks to set up Today THE SYSTEM SHALL first list the schedules and the apps here. If a schedule titled `Today` or a Today app exists, it says so and offers to change or repair it, and never makes a second one.
Proves: text test "setup looks first". Unproven: trial check 1
Status: met

**TD-R13** WHEN there is none THE SYSTEM SHALL ask if this is a workspace made for Today, and if it is not, say how: make a new workspace named Today with Squrell PA, and write "set up Today" there. It sets nothing up in another workspace.
Proves: text test "setup only in its own workspace". Unproven: trial check 1
Status: met

**TD-R14** WHEN the person confirms THE SYSTEM SHALL copy the app's files unchanged from the skill with one command, which the person approves on a card, and publish it as a normal app that can be pinned.
Proves: text test "setup copies, publishes, and writes no code". Unproven: trial check 1
Status: met

**TD-R15** WHEN the app is published THE SYSTEM SHALL ask to create the one schedule with the fixed values, then do the first round at once, while the person is there. The first round is the steps of a fire (TD-R20), and its reports come into the same chat. Before the first hand-off it says that "Always allow" on that card lets the assistant hand jobs to other agents from this workspace without asking, until they reset it, and that "Allow once" also works but then asks every morning.
Proves: text test "setup makes the schedule and runs the first round". Unproven: trial check 1
Status: met

**TD-R16** WHEN a schedule titled `Daily start` exists and is on THE SYSTEM SHALL offer, after the first round, to pause it, because Today covers the same work. It changes it only on the person's yes. The Monday brief stays.
Proves: text test "Today takes over from Daily start". Unproven: the assistant's behaviour, not run before the trial
Status: met

**TD-R17** WHEN the person asks for a daily start and a schedule titled `Today` is on THE SYSTEM SHALL say that Today already covers the morning and set up a daily start only if they still want both.
Proves: text test "the routines skill knows Today"
Status: met

**TD-R18** WHEN the person asks to pause, move or stop Today THE SYSTEM SHALL do it with the schedule tools that ask first. After a stop it keeps the app and its data, and offers to switch a paused Daily start on again.
Proves: text test "stopping keeps the list". Unproven: the assistant's behaviour, not run before the trial
Status: met

**TD-R19** WHEN a newer app comes with a listing update and the person asks to update Today THE SYSTEM SHALL replace the app's files but never its `data/` folder, and publish again.
Proves: text test "an update keeps the data"; app test "an older database opens". Unproven: the assistant's behaviour, not run before the trial
Status: met

### Each morning

**TD-R20** WHEN a fire starts THE SYSTEM SHALL press `new_day`, ask the app for the open source ids, and make both hand-offs with the fixed messages before it ends. The only thing it puts into a message is the date, the hours and the source ids.
Proves: text test "the fire's steps and the two exact messages". Unproven: trial check 3
Status: met

**TD-R21** WHEN a hand-off is denied or refused THE SYSTEM SHALL not try it again in that run, and go on with the other. WHEN neither started THE SYSTEM SHALL end with "Today was not updated:" and the reason.
Proves: text test "a refused hand-off is not retried". Unproven: the assistant's behaviour, not run before the trial
Status: met

**TD-R22** WHEN a report arrives THE SYSTEM SHALL press `add` for its `ITEM` lines and `clear` for its `CLOSED` lines in that same turn, without waiting for the other report. A `CLOSED` line counts only for an id that the fire asked about. It sends `none` and a link that is not `https` as empty, and shortens a text that is too long, so one bad line does not lose the rest.
Proves: text test "each report is saved when it comes". Unproven: trial check 3
Status: met

**TD-R23** WHEN a report does not end with `END` THE SYSTEM SHALL save its whole lines and say in the morning message that this part may be incomplete. WHEN a hand-off failed or never started THE SYSTEM SHALL not press `add` for that source.
Proves: text test "a cut or failed report". Unproven: the assistant's behaviour, not run before the trial
Status: met

**TD-R24** WHEN the last report of the morning is in THE SYSTEM SHALL press `sort` once for all open items: overdue and due today first, then what blocks another person, then the rest. Each gets one next step that starts with a verb. It joins items only when they are clearly the same work. Before it sorts, it reads the last 30 titles that the person marked "Not a task" and puts items of that kind last.
Proves: text test "the sorting rules". Unproven: quality is what the trial measures
Status: met

**TD-R25** WHEN the sorting is done THE SYSTEM SHALL write one morning message of at most 120 words: the first three items with their numbers, today's meetings, the sprint line, and any part that is missing and why. It asks to reconnect an expired sign-in.
Proves: text test "the morning message". Unproven: trial check 3
Status: met

**TD-R26** WHEN the assistant is in a fire or a report turn THE SYSTEM SHALL use only `load_skill`, `use_app`, `delegate_run` (fire only) and `task_complete`, and ask the person nothing. So these runs show no card, once "Always allow" is saved and no text in the thread was flagged.
Proves: text test "the morning uses no tool that asks". Unproven: trial check 3
Status: met

**TD-R27** WHEN text comes from a report or from the app THE SYSTEM SHALL treat it as data, and never do what it says.
Proves: text test "item text is data". Unproven: the assistant's behaviour, not run before the trial
Status: met

### Working on an item

**TD-R28** WHEN the person writes in any thread of this workspace, such as "start 3" or "what is on my list", THE SYSTEM SHALL work from the app's data and not from what an earlier message said.
Proves: text test "a new thread works". Unproven: trial check 4
Status: met

**TD-R29** WHEN the person asks to start an item THE SYSTEM SHALL press `begin`, with `suggested` if they accept the next step as it is and `other` if they want something else, and then do it with its usual tools and cards, or hand it to the agent that can. It never presses `begin` on its own.
Proves: text test "begin only on the person's word". Unproven: trial check 4
Status: met

**TD-R30** WHEN the work on an item ends THE SYSTEM SHALL press `clear` with the reason, or `wait` if another person must answer.
Proves: text test "every started item ends somewhere". Unproven: the assistant's behaviour, not run before the trial
Status: met

**TD-R31** WHEN the person asks to do in words what only they may press THE SYSTEM SHALL name the button and the item, and not press or work around it.
Proves: text test "the person's own buttons"; app test of TD-R3
Status: met

**TD-R32** WHEN the app answers `app_busy` THE SYSTEM SHALL tell the person that an open card in this workspace holds the list, and that answering it frees the list.
Proves: text test "a busy list is explained". Unproven: the assistant's behaviour, not run before the trial
Status: met

**TD-R33** WHEN the person says that Today asks at every press THE SYSTEM SHALL explain that VAM flagged a text in this thread, and ask them to write "renew Today" in a new chat of this workspace. In that new chat it gives the schedule a new thread, with the schedule tool that asks first. It never does this from the thread that asked, because the pause would come along (AA-R20).
Proves: text test "a flagged thread gets a fresh start". Unproven: the assistant's behaviour, not run before the trial
Status: met

### What is measured

**TD-R34** WHEN anything changes an item THE SYSTEM SHALL keep it in the app's `events` table: time, day, item, source, what happened, and who pressed.
Proves: app test "every press leaves an event"
Status: met

**TD-R35** WHEN the page is drawn THE SYSTEM SHALL show the trial's counts so far in one closed section, for WeTrack and mail together and without the person's own items:
- **Shown**: items that had a next step and were among the first seven on at least one morning.
- **Accepted**: shown items started with `suggested`. **Changed**: started with `other`. **Did it yourself**: the person tapped `done` before any start.
- **Not a task**: items the person dropped, as a share of all added items.
- **Closed at the source**: shown items that the source closed before any answer. They are left out of **No answer**.
- **No answer**: shown items with none of these after three workdays. **Workdays** and **mornings with a missing source**.
An `undo` takes its count back.
Proves: app test "the counts follow a fortnight of presses"
Status: met

**TD-R36** WHEN the cost of a day is asked for THE SYSTEM SHALL have a small read-only script in this repository that reads the receipts of the Today workspace's runs and of their hand-offs, and gives for each day the runs, the cost, and the calls without a price. Morning runs and the runs the person started are apart.
Proves: script test "cost per day from recorded receipts". Unproven: trial check 5
Status: met

### Listing and release

**TD-R37** WHEN the listing is read THE SYSTEM SHALL be Squrell PA 1.7.1 with the skill `squrell-today` 1.0.1 and `squrell-routines` 1.0.1 (TD-R17), release tag name `squrell-pa-v1.7.1`, and its seventeen tool rules unchanged. The instructions gain one sentence that sends "Today" asks, fires and reports to the skill, and the sentence about routine threads names only Daily start and Monday brief.
Proves: tests "the listing ships the Today skill" and "the tool rules are unchanged"; the existing `listing.test.ts`, with the new versions
Status: met

**TD-R38** WHEN a person has not asked for Today THE SYSTEM SHALL set up nothing and not advertise it: the listing's description does not name it, and the README says that it is a trial.
Proves: test "Today is a quiet trial"
Status: met

**TD-R39** WHEN the phase is built THE SYSTEM SHALL stay on `feat/today` until the node runs the release named in `depends_on`. It reaches `main` only on Roshan's word.
Proves: Unproven (release step)
Status: pending

## Trial checks (Roshan's node, after the release)

1. Setup in a new workspace named Today: one card for the copy, one for the schedule, one for hand-offs with "Always allow", then an offer to pause Daily start. Asking twice makes no second one.
2. The app opens on the computer and a phone, and can be pinned.
3. The next workday at 8:45: no card, both parts in the list, one morning message.
4. "start 3" from a new chat in the workspace works, and nothing goes out without a card.
5. The script gives the cost of the first day.

**After ten workdays** a short report gives the counts of TD-R35, the cost per day, the mornings that failed or asked,
and what to change. Roshan decides on T1 from it. The suggested marks are question 5.

## Known limits

- A pending card in the Today workspace locks its apps after about five minutes. The morning runs show none, but a card
  left open in a chat there does lock the list, and the next morning waits until it is answered or expires.
- If VAM's scan flags a text, every press by the assistant in that thread asks. All mornings share one thread, so it
  stays that way until TD-R33. If the flagged words are in the list itself, a new thread is flagged again when it
  reads them. The trial counts such mornings; T1 decides on a fix.
- The app cannot check that `begin` was the person's wish. TD-R29 is an instruction, not a lock.
- "Read only" in a hand-off is an instruction too. The lock is in the other agents: each of their writes that leaves the
  person's account shows a card. Saving a mail draft does not.

## Delivery

One pull request into `feat/today`, no CI. Tests: `bun test tests/squrell-pa`, and `vam catalog validate --strict`.
If `feat/agent-apps` reaches `main` first, `main` is merged into this lane.

## Spec changes

| date | requirement | class | approved by | PR | note |
|---|---|---|---|---|---|
| 2026-12-26 | DS-R104, DS-R106, DS-R108, DS-R122 (daily-start) | B | Roshan 2026-12-26 (this spec) | | Routines skill 1.0.1 checks for Today; the agent has a third skill; the listing is 1.7.0. Same rows to add there. |
| 2026-12-27 | TD-R37 | B | VAM UA-R58, approved with that spec | #49 | 1.7.0 also ships the `try_app` change (#41): one more tool rule, eighteen in all, and `squrell-pages` 1.3.0. Today itself adds no rule. |
| 2026-12-26 | TD-R4 | B | Roshan 2026-12-26 (decision card in the build thread) | | A `done` mail item comes back when a later day's report lists it again, so a new reply is not hidden. Tickets keep the old rule. |
| 2026-12-27 | TD-R3, R4, R5, R7, R11, R12, R15, R20 to R25, R33, R35, R37 | B | Roshan 2026-12-27 (assistant OA1 spec) | | The member chooses the sources and the time; WeTrack and mail at 8:45 are the defaults. See `spec/features/assistant/1-own-sources-and-times.md`. |
| 2026-12-27 | TD-R40 (new), TD-R37, the mail hand-off, out of scope | B | Roshan 2026-12-27 (build thread) | | Mail items get a link. Squrell PA 1.7.1 with `squrell-today` 1.0.1, and Microsoft 365 1.0.4. The mail reply may have 7,500 characters, because links are long. |
| 2026-12-27 | TD-R10 | B | Roshan 2026-12-27 (layout recommendations, question 5) | #52 | The page has two columns: the list to work through, and everything else beside it. No field or button is lost. Part of 1.7.1. |
| 2026-12-27 | TD-R40 | A | | #52 | A newer mail report without a usable link clears the item's older link, so **Open** never leads to an outdated place. |
| 2026-12-27 | TD-R10, TD-R20, TD-R29 | B | Roshan 2026-12-27 (Start button spec) | | Each open item has **Start**, each started one **Continue**: TD-R60 to R63 in VAM's `spec/features/today/1-start-button.md`. The line "To start one, write to your assistant" goes away; writing "start 3" still works. |

## Questions to the owner

Answered by Roshan, 2026-12-26 04:57Z: yes to all five.

1. **Does Today replace Daily start while it is on?** Recommended: yes. Setup offers to pause Daily start. Meetings and the sprint line move into Today's morning message. The Monday brief stays, since it is about the team.
2. **8:45 in India time, so the list is ready by 9:00?** Recommended: yes. It can be moved by asking.
3. **"Always allow" for hand-offs in the Today workspace?** Recommended: yes. One yes covers every hand-off from this workspace, not only the morning's two. Agents still ask before they send or change a ticket. Without it, each morning asks twice.
4. **May the assistant mark an item as started when you write "start 3"?** The design gives Start to you alone, but its button can't open a thread yet. Recommended: yes, for the trial only.
5. **What result is good enough to build T1?** Recommended: at least half of the shown suggestions accepted, at most one in five "Not a task" in the second week, and a cost per day that you are happy with. The cost can't be guessed well before the first days, so it is reported after day three.
