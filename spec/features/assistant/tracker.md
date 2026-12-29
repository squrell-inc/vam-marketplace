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

## Phase TM2: read Teams

Spec: [`2-teams-read.md`](2-teams-read.md) (TM-R100 to TM-R170). Build plan page, approved by the owner on 2026-12-27: https://claude.ai/artifact/FsbPQBXRWdtdoxdbcpYXFp

| Wave | Builds | Requirements | Pull request |
|---|---|---|---|
| 0 | `tests/m365-teams/`, failing first | all of this repo | #55 |
| 1 | the skill `m365-teams` 1.0.0 | R100 to R122 | #55 |
| 2 | the mark on mail reads, the Executive assistant, listing 1.2.0, the workflow | R130 to R142 | #55 |
| 3 | the connector's text in VAM, "Sign in again" in Squrell App | R150, R160, R161 | VAM #595, Squrell-App #169 |

No CI, no model, no node and no real Microsoft account was used.

### Checks

| Check | Result |
|---|---|
| `bun test tests` | 277 pass |
| `vam catalog validate`, `vam connector validate` (VAM `c3d38d62`) with the workflow's own filter | exactly the two accepted findings |
| `cargo test -p vam-spec --lib connector` | 93 pass |
| Squrell-App `vitest run`, `tsc` | 2,987 of 2,988 pass; `PinTile.test.tsx` failed once under load and passes alone |
| the tile at 390 and 1280 pixels wide, with a made-up VAM | looked at |

### Review

A separate read-only reviewer checked every requirement and tried odd answers. It found a good answer that can't be read shown as an empty
result, an attachment missing from a chat's preview, an app's name missing in search, list items broken into lines, and `more` false after
a slow name. All are fixed, each with a test. Requirements: 21 of 22 met; TM-R170 is the release itself.

### At the release

- Order: nodes, app, listing (TM-R170). Settle the listing's version (`marketplace.json`, `listing.test.ts`).
- Move `VAM_COMMIT` in `validate.yml`, and the commit in the README, from the lane to the released commit. Done for the rc.11 release: `b13bb8b`.
- The owner's real test: seven steps in the spec. Only it can show Microsoft's words for a missing permission, whether search takes
  `from:` and `sent>=` as sent, and which ids a real match names.

### For TM3 and TM4

- `lib/names.ts` has the naming function, `lib/places.ts` the places. A chat's name shows five people, so TM3 must compare more.
- Each skill is installed alone, so nothing may be imported from `m365-mail`.

## Phase TM3: send in Teams

Spec: [`3-teams-send.md`](3-teams-send.md) (TM-R200 to TM-R260). Build plan page, approved by the owner on 2026-12-28: https://claude.ai/artifact/6PNjUBWKk5JLxmuASnD7tZ

| Wave | Builds | Requirements | Pull request |
|---|---|---|---|
| 0 | `tests/m365-teams/send.test.ts` and the shared stand-in for Teams, failing first | all of this repo | #56 |
| 1 | names that list everybody and mark people from outside, `replyName` | R210, R211 | #56 |
| 2 | `teams_send`, its card, the Executive assistant, listing 1.3.0 | R200 to R232 | #56 |
| 3 | the app draws a skill's card, with texts that can be edited | R240, R241 | Squrell-App #171 |
| 4 | a changed method is refused, no early "Done", the scenario | R250 to R252 | VAM #599 |

No CI, no real model and no real Microsoft account was used.

### Checks

| Check | Result |
|---|---|
| `bun test tests` | 306 pass |
| `vam catalog validate`, `vam connector validate` (VAM `c7ef5dd5`) with the workflow's own filter | exactly the two accepted findings |
| Squrell-App `vitest run`, `tsc` | 2,999 pass, no type errors |
| Squrell-App browser tests: always-allow, ask-colleague, chores, my-assistant, notifications | 49 pass |
| the listing's own card at 390 and 1280 pixels wide, an edit sent from the chat and from the panel, with a made-up VAM | looked at |
| VAM unit tests: vam-spec 807, vam-e2e 324, vam-network 180, and of vam-orchestrator the journal, host tool, connection and approval tests | all pass |
| VAM scenarios: `a-message-goes-out-once-with-the-edited-words` and the three nearest ones | pass |

### Review

A separate read-only reviewer checked every requirement, per repository. It found that hidden signs in a name were taken away before the
comparison, that an answer cut off in the middle lost its status, and that a chat without a member list could be sent to. All are fixed,
each with a test. The last review, over all three repositories, found that an edit was lost when a send failed: the failure now carries
the approved words.

### Known gaps

- After a lost answer, an old post with the same words that moves up in a channel in those 3 seconds can be taken for the new one (R226).
- VAM counts addresses, not writes: a tool with one address that writes there twice can still read "Done" after a stop.
- The card says why it always asks in VAM's own words, "Skill m365-teams marks teams_send approvalRequired."
- An edit lives in the open card. Closing the panel or changing the chat brings the first words back, in view.

### At the release

- Order: nodes, app, listing (TM-R260). Settle the listing's version (`marketplace.json`, `listing.test.ts`).
- The app's change shows on the mail, booking, monday and WeLead cards too. Look at each once.
- The owner's real test: seven steps in the spec.

### For TM4 and TM6

- `teams_send` always asks, so an agent in a round can't send without a card.
- The tests share one stand-in for Teams, `tests/m365-teams/stand-in.ts`.

## Phase TM6, part A: questions in their own chats (Squrell App)

Spec: Squrell-App `spec/features/assistant/6-prepared-threads.md` (TM-R600 to R606 met). Squrell-App #172, merged into `feat/assistant` on 2026-12-28. Build plan page, approved by the owner on 2026-12-28: https://claude.ai/artifact/XKAMMQjXaaYoUMHRKRN3n4

| Check | Result |
|---|---|
| Squrell-App `vitest run`, `tsc` | 3,052 pass, 2 skipped |
| `e2e/prepared-threads.spec.ts`, four scenarios with a made-up VAM | pass |
| Two read-only reviews | all findings fixed; the last fix has its own test but no third review. Known gap: if reloading the open chat's history fails during a look, it isn't tried again until the chat is opened again |
| `e2e/spaces-threads-schedule.spec.ts`, named by the spec | not run: it can't load on the lane, it imports the removed `createSchedule` |
| `e2e/chat-steer-stop.spec.ts`, keyboard entry | fails, and fails the same on the lane without this change |
| CI, a real node, the Mac app, a real phone, a real model | not run. The spec's five checks by hand also need part B |

Part B (TM-R620 to R624: the rule and Today's round) waits for TM4. It takes `Needs you:` from TM4's next steps.
Release order: nodes with TM5, the app with part A, then the listing.
