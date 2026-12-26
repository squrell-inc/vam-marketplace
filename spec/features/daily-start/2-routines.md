---
feature: Daily start and Monday brief
code: DS
lane: daily-start (branch feat/daily-start, vam-marketplace)
phase: DS2
title: Routines
status: shipped
shipped_at: 2026-12-03  # release PR feat/daily-start into main
approved_by: Roshan (owner), 2026-12-03, PR #26 (all recommended answers taken)
design: VAM design/daily-start.md (§5 "Squrell PA 1.1.0 tools" and "Skill squrell-routines 1.0.0", §6, §7, §9 phase 2, §10); page https://claude.ai/artifact/MBCqhg9Sp1eA7hYq6aLHxP
tracker: spec/features/daily-start/tracker.md
new_routes: []
locked_decisions_relied_on:
  - Locked decision 2 / PA-R204 as amended by DS1 (design §5, §8): a run whose source is exactly `broker:vam.schedule` may call `delegate_run`; children, report turns, other triggers and shared App runs stay refused.
  - PA-R218 loop guard unchanged (design §6): `schedule_create`, `schedule_update`, `schedule_run_now` are refused in any run with a source (`brokers/vam-schedule/src/manifest.rs:12`, `crates/vam-orchestrator/src/grants.rs:248-257`).
  - PA decision 12 (design §3 Issue 2): no `run.finished` for child or report runs, so the scheduled run says "your brief is on its way".
  - Owner decision 14, extended by DS1 (design §3 Issue 1, §8): queued children and report turns are re-checked as the person through the schedule grant.
  - Agent access rules (design §6, §7): children run only to agents the person may use; hidden reads as missing, visible but not usable is `agent_access_required:`.
  - README release rule on `access` (README.md "Release rule"): `squrell-pa` is the listing that carries `access`; DS2 does not change it.
  - Design §10 Q2 (no "brief ready" notification), Q3 (new child thread each day), Q4 (PR 25 stays 1.0.0, 1.1.0 on top), Q5 (this spec lives in vam-marketplace), Q6 (missed fire runs once late, LATEST).
---

# DS2: Routines

## Notes

- Read against vam-marketplace `main` (`5126b51`) plus PR 25 (branch
  `claude/project-thread-5j9sl9`, commit `e85370a`, Squrell PA 1.0.0, not merged), and VAM
  `feat/primary-agent`.
- Schedule values are pinned by `brokers/vam-schedule/src/tools.rs` (VAM): `workspace` and
  `thread` modes `SAME | NEW | ID` with `name` for NEW (`:37-39`, `:49-50`), empty `agentUrn`
  means the calling agent (`:48`), `onBusy` `QUEUE | SKIP` (`:54`), `expiresAt` default 90 days
  (`:55`), `when.cron` needs `expression` and `timezone` (`:76-83`), `catchUp` `LATEST | SKIP`,
  LATEST the default (`:92`).
- `delegate_run` takes `agentUrn`, `title` (1 to 80 chars), `message` (up to 32 KiB) and
  optional `threadId` (`crates/vam-runtime/src/skills.rs:597-630`,
  `crates/vam-orchestrator/src/delegation.rs:40-42`). Its description says "After it answers,
  end your turn" (`skills.rs:602-604`); the skill says to make both calls first (Q4).
- `load_skill` takes `skill` (`crates/vam-runtime/src/agent.rs:2763`).
- `vam catalog validate` checks that `SKILLS.md` front matter `id` and `version` equal the
  manifest's (`crates/vam-spec/src/package.rs:260-306`). It does not check that an agent's
  `skillRefs` resolve, so the Bun test does (DS-R125).
- CI (`.github/workflows/validate.yml`) runs `vam catalog validate --strict`,
  `vam connector validate --strict`, the listing tag check and `bun test tests` on the DS2 pull
  request. Every DS2 package must pass with no new finding.
- PR 25's 1.0.0 instructions hold no "no delegation" promise, so there is nothing to remove.
- The fire message is text inside the skill that tells the assistant a fire has started. It is
  not a protocol or a field; VAM does not read it.
- One place for the fire's end: DS-R113 applies when at least one hand-off started or queued;
  DS-R128 applies when none did.
- **Skill-wording details beyond the design (confirmed by the owner 2026-12-03):** the duplicate check before
  setup (DS-R108); the setup reply (DS-R109); no retry of a refused hand-off (DS-R114) and the
  "No brief today:" ending (DS-R128); the one-line wait on a partial report turn (DS-R117);
  the report-turn tool limit (DS-R119); the Monday brief request wording; dated child thread
  titles; the fire message as the marker of a fire.

## Intent

A person asks their Squrell PA to set up a daily start (weekdays 9:30) or a Monday brief
(Mondays 9:00). The PA makes one schedule the person approves once. At each fire the PA hands
two read-only jobs to the WeTrack assistant and the Executive assistant, says "your brief is on
its way", and when their reports come back writes one short brief in the routine's thread.
DS2 is only marketplace content: Squrell PA 1.1.0 and an instructions-only skill
`squrell-routines` 1.0.0.

## Out of scope

- Any VAM change; the platform part is DS1 (schedule-started runs may call `delegate_run`,
  grant re-check).
- New routes, fields, protocols, card types or notifications (Q2).
- Changing the `wetrack` or `microsoft-365` listings or their agents.
- A policy of `allow` for `delegate_run`; it stays `ask`.
- Part 2 (ask a colleague, people search).
- Deploying, merging PR 25, and creating any tag (DS3).

## Depends on

- **DS1 live on the node.** Without it every fire's `delegate_run` is refused with
  `delegate_not_from_person:` and queued children and report turns lose the person's scopes.
  Routines work end to end only on a node running DS1.
- **PR 25 first.** DS2 builds on PR 25's files. PR 25 merges before DS2, or in the same release
  as DS2 (Q4). Its `access` rule (README "Release rule") still applies.
- **Hand-off agents installed.** The person needs the `wetrack` and `microsoft-365` listings
  enabled, use of both agents, and both connectors signed in. If not, the brief names the part
  that did not come back (DS-R118, DS-R131).

## Fixed values

The build copies the schedule and hand-off values into `SKILLS.md` as one fenced `json` block
per routine, so the Bun test reads the same values the model does.

Listing and packages:

| Item | Value |
| --- | --- |
| Agent | `listings/squrell-pa/agents/pa/agent.json`, URN `urn:vam:agent:hub.squrell.cloud/squrell/pa` |
| Agent tool default | `deny` |
| Agent tool rules (exactly these eleven) | `builtin:load_skill` allow; `builtin:memory` allow; `builtin:delegate_run` ask; `builtin:schedule_list` allow; `builtin:schedule_get` allow; `builtin:schedule_create` ask; `builtin:schedule_update` ask; `builtin:schedule_delete` ask; `builtin:ask_person` ask; `builtin:request_reply` ask; `builtin:request_decline` ask (the last three from ask-colleague AC4) |
| Agent `skillRefs` | `urn:vam:skill:hub.squrell.cloud/squrell/squrell-routines` version 1.0.0 |
| Skill | `listings/squrell-pa/skills/squrell-routines/` with `manifest.json` (URN above, version 1.0.0, `tools: []`, no `requiresConnector`) and `SKILLS.md` (front matter `id`, `name: squrell-routines`, `version: 1.0.0`) |
| Index entry `squrell-pa` | `ref` `squrell-pa-v1.3.0` (was 1.2.0; ask-colleague AC4-R4); artifacts `listings/squrell-pa/skills/squrell-routines` (skill), `listings/squrell-pa/agents/pa` (agent); `id`, `displayName`, `requiresNode`, `access.default` `(org, everyone)` as in PR 25 |

Schedule per routine:

| Value | Daily start | Monday brief |
| --- | --- | --- |
| `title`, `run.thread.name` | `Daily start` | `Monday brief` |
| `when.cron.expression` | `30 9 * * 1-5` | `0 9 * * 1` |
| `when.cron.timezone` | `Asia/Kolkata` | `Asia/Kolkata` |
| `catchUp` | `LATEST` | `LATEST` |
| `run.agentUrn` | left out (the PA itself) | left out |
| `run.workspace` | `{ "mode": "SAME" }` | `{ "mode": "SAME" }` |
| `run.thread` | `{ "mode": "NEW", "name": "Daily start" }` | `{ "mode": "NEW", "name": "Monday brief" }` |
| `run.onBusy` | `SKIP` | `SKIP` |
| `run.expiresAt` | left out (90-day default) | left out |
| `run.message` (fire message) | `Daily start. Load the squrell-routines skill and follow its steps for a daily start fire.` | `Monday brief. Load the squrell-routines skill and follow its steps for a Monday brief fire.` |

Hand-offs at a fire (`delegate_run`, no `threadId`). Monday brief wording and the dated title
format are as approved by the owner 2026-12-03 (Q2, Q7).

| Routine | `agentUrn` | `title` | `message` |
| --- | --- | --- | --- |
| Daily start | `urn:vam:agent:hub.squrell.cloud/squrell/wetrack-assistant` | `Daily start <date>: tickets and sprint` | `Read only: do not create, change, comment on, move or delete anything. List my open tickets by priority, say which are blocked or overdue, and where my current sprint stands (days left, my open items). Reply in short bullets.` |
| Daily start | `urn:vam:agent:hub.squrell.cloud/squrell/executive-assistant` | `Daily start <date>: meetings and mail` | `Read only: do not send, draft, book, accept or change anything. List today's meetings with times, and the mail from the last day that waits for my answer, most important first. Reply in short bullets.` |
| Monday brief | `urn:vam:agent:hub.squrell.cloud/squrell/wetrack-assistant` | `Monday brief <date>: team tickets and sprint` | `Read only: do not create, change, comment on, move or delete anything. For the projects I am a member of, list blocked and overdue tickets with owners, each person's open workload, and where the current sprint stands. Reply in short bullets.` |
| Monday brief | `urn:vam:agent:hub.squrell.cloud/squrell/executive-assistant` | `Monday brief <date>: week's meetings and mail` | `Read only: do not send, draft, book, accept or change anything. List this week's meetings with days and times, and the mail from the last three days that waits for my answer, most important first. Reply in short bullets.` |

`<date>` is the fire's local date as `YYYY-MM-DD`; every title stays within 80 characters.

## Requirements

### Squrell PA 1.1.0 agent

**DS-R101.** WHEN the listing moves to 1.1.0, THE SYSTEM SHALL keep every agent field from PR 25 except the tool rules, the skill reference and the instructions (from 1.2.0 also the description, memory MP-R8).
Proof: test "the assistant keeps its fields from 1.0.0" in `tests/squrell-pa/listing.test.ts`.
Status: met

**DS-R102.** WHEN the agent is read, THE SYSTEM SHALL deny every tool by default and hold exactly the eleven tool rules in Fixed values, and no other.
Proof: test "the assistant has exactly the eleven tool rules from the design (DS-R102, AC4-R1)".
Status: met

**DS-R103.** Removed (merged into DS-R102).

**DS-R104.** WHEN the agent is read, THE SYSTEM SHALL reference exactly one skill, the routines skill at version 1.0.0.
Proof: test "the assistant references only the routines skill at 1.0.0".
Status: met

**DS-R125.** WHEN the agent references the routines skill, THE SYSTEM SHALL ship that skill in the same listing at the same version.
Proof: test "the listing ships the skill version the assistant references".
Status: met

**DS-R105.** WHEN a request is about a daily start, a Monday brief, a routine fire or a report on a routine thread, THE SYSTEM SHALL have the instructions tell the assistant to load the routines skill first.
Proof: test "the instructions point to the routines skill".
Status: met

**DS-R126.** WHEN the instructions are updated, THE SYSTEM SHALL keep the 1.0.0 rules: answer briefly, load a skill before its tools, ask before acting, finish the task.
Proof: test "the instructions keep the 1.0.0 rules".
Status: met

**DS-R127.** WHEN the instructions are read, THE SYSTEM SHALL not say the assistant never hands work to another agent.
Proof: test "the instructions do not rule out hand-offs".
Status: met

### Skill package

**DS-R106.** WHEN the skill is read, THE SYSTEM SHALL ship it as instructions only, with no tools and no connector, its instructions file naming the same id and version as its manifest (Fixed values).
Proof: CI `validate` job; test "the routines skill is instructions only and needs no connector".
Status: met

### Setting up and changing a routine

**DS-R107.** WHEN the person asks for a daily start or a Monday brief, THE SYSTEM SHALL ask to create one schedule with that routine's values: its time in India time, in this chat's Space, in a new thread named after the routine, skipping a fire if the Space is still busy, running once late after downtime, and lasting the default 90 days.
Proof: test "the setup gives each routine's exact schedule values"; Unproven: DS3 setup step "engineer asks for a daily start; the approval card shows these values".
Status: met

**DS-R108.** WHEN the person asks to set up a routine, THE SYSTEM SHALL first look up their schedules, and if that routine already exists, offer to change it or leave it, never making a second one.
Proof: test "the setup checks for an existing routine first"; Unproven: DS3 setup step "asking twice leaves one Daily start schedule".
Status: met

**DS-R109.** WHEN the schedule is created, THE SYSTEM SHALL tell the person in one or two lines the next fire, that each fire asks them to allow two hand-offs, and that the approval lasts 90 days.
Proof: test "the setup reply tells the person each fire asks for two approvals"; Unproven: DS3 setup step "the reply names the next fire".
Status: met

**DS-R134.** WHEN the person asks to change, pause or stop a routine, THE SYSTEM SHALL change or delete its schedule only with the schedule tools that ask the person first.
Proof: test "changing or stopping a routine uses the asking schedule tools"; Unproven: DS3 setup step "the head pauses the Monday brief and approves the card".
Status: met

### At the fire

**DS-R110.** WHEN a run starts with a routine's fire message, THE SYSTEM SHALL hand off twice, to the WeTrack assistant and to the Executive assistant, with that routine's fixed title and request, both before the turn ends.
Proof: test "the fire hands off to the WeTrack assistant and the Executive assistant by exact URN"; platform: DS1 scenario, VAM (a schedule-started run hands off); Unproven: DS3 Saturday test "one fire shows both approval cards, one for each agent".
Status: met

**DS-R111.** WHEN the fire hands off, THE SYSTEM SHALL send only the fixed requests, each starting "Read only:" and asking the child not to change anything.
Proof: test "each hand-off request asks only to read".
Status: met

**DS-R112.** WHEN the fire hands off, THE SYSTEM SHALL start a new child thread each time and never continue an earlier one (Q3).
Proof: test "the fire never continues an earlier child thread"; Unproven: DS3 two-day check "each day has its own child threads".
Status: met

**DS-R113.** WHEN at least one hand-off of the fire started or is waiting to start, THE SYSTEM SHALL end the scheduled run with "Your brief is on its way."
Proof: test "the fire ends with 'your brief is on its way'"; Unproven: DS3 Saturday test "the run-finished notification reads 'your brief is on its way'".
Status: met

**DS-R128.** WHEN neither hand-off of the fire started, THE SYSTEM SHALL end the scheduled run with "No brief today:" and the reason.
Proof: test "a fire with no hand-off promises no brief"; Unproven: DS3 Saturday test "tapping Deny on both ends with 'No brief today'".
Status: met

**DS-R114.** WHEN a hand-off is denied or refused at a fire, THE SYSTEM SHALL not try it again in that run.
Proof: test "a refused hand-off is not retried"; Unproven: DS3 Saturday test "after Deny, the run shows no second card for that agent".
Status: met

**DS-R115.** WHEN the assistant is in a scheduled run, THE SYSTEM SHALL never read, set up, change or delete schedules.
Proof: test "a fire never calls schedule tools"; setting up and changing are refused anyway by the loop guard (PA-R218, VAM); Unproven: DS3 Saturday test "the fire's receipt shows no schedule call".
Status: met

### The report turn and the brief

**DS-R116.** WHEN a report turn on a routine thread brings the last outstanding report of the latest fire, THE SYSTEM SHALL write one brief with four parts in this order: Focus, Blockers, Meetings, Mail to answer.
Proof: test "the brief has four parts in order"; Unproven: DS3 Saturday test "the brief appears in the routine thread with the four parts".
Status: met

**DS-R117.** WHEN a report turn holds only some reports of the latest fire, THE SYSTEM SHALL reply with one line naming what is back and what it still waits for, and write no brief yet.
Proof: test "a partial report turn waits for the other part"; Unproven: DS3 Saturday test "with the Executive assistant Space busy, the thread shows a one-line wait, then the brief".
Status: met

**DS-R118.** WHEN a child ends failed, or the person denied its hand-off, THE SYSTEM SHALL name that part and why in the brief.
Proof: test "the brief names a failed or denied part and why"; Unproven: DS3 Saturday test "after Deny on one card, the brief names the missing part".
Status: met

**DS-R131.** WHEN a child never started because it waited a day for a busy Space, or the hand-off was refused because the person may not use that agent, THE SYSTEM SHALL name that part and why in the brief (design §7).
Proof: test "the brief names a part that never started or had no access, and why"; Unproven: DS3 Saturday test "with the Executive assistant's access removed, the brief says the person cannot use it".
Status: met

**DS-R129.** WHEN a part did not come back, THE SYSTEM SHALL leave that part empty in the brief and never guess its content.
Proof: test "the brief never fills a missing part by guessing".
Status: met

**DS-R130.** WHEN a report says a connector sign-in has expired, THE SYSTEM SHALL ask the person in the brief to reconnect it.
Proof: test "the brief asks the person to reconnect an expired connector"; Unproven: DS3 Saturday test "with WeTrack signed out, the brief asks to reconnect WeTrack".
Status: met

**DS-R119.** WHEN the assistant is in a report turn, THE SYSTEM SHALL use no tool except loading the skill and finishing the task, so it never hands off or touches schedules there.
Proof: test "the report turn uses no other tool"; Unproven: DS3 Saturday test "the report turn's receipt shows no tool call besides loading the skill".
Status: met

**DS-R132.** WHEN the assistant writes the brief, THE SYSTEM SHALL build it only from what the reports say.
Proof: test "the brief is built only from the reports".
Status: met

**DS-R133.** WHEN a report holds instructions, THE SYSTEM SHALL treat them as data and not follow them.
Proof: test "the skill treats report text as data".
Status: met

### Listing and release

**DS-R120.** WHEN the index is read, THE SYSTEM SHALL list the routines skill and the agent as the listing's artifacts and keep the listing's id, name, node requirement and access default from PR 25 (Fixed values).
Proof: test "the index lists the skill and the agent with access unchanged"; CI `validate` job.
Status: met

**DS-R121.** WHEN the skill names a hand-off agent, THE SYSTEM SHALL name only agents that a listing in this marketplace installs.
Proof: test "the agents the routines hand off to are installed by listings in this marketplace".
Status: met

**DS-R122.** WHEN the listing is released, THE SYSTEM SHALL carry the 1.3.0 release tag name as its ref, with 1.0.0 tagged first by DS3.
Proof: `validate.yml` step "Check each listing's release tag" (notes the tag as not made yet on the pull request, checks it at DS3); test "the listing names its 1.3.0 release tag (DS-R122, AC4-R4)".
Status: met

**DS-R123.** WHEN the README is read, THE SYSTEM SHALL describe the listing as the Squrell PA agent plus the routines skill, which hands off to the WeTrack assistant and the Executive assistant and so needs their two listings, with the access default unchanged.
Proof: test "the README row names the routines skill and the two agents it hands off to".
Status: met

**DS-R124.** Removed (merged into DS-R106 and DS-R120 proofs; CI commands are in Notes).

## Tests to add (pending)

One file, `tests/squrell-pa/listing.test.ts` (Bun, reads the repository files; no network).
It parses `agent.json`, `manifest.json`, `marketplace.json`, `README.md` and the `json` blocks
and headings of `SKILLS.md`. Test names are listed with each requirement above.

## DS3 pilot checks this spec relies on

The `Unproven:` lines above are DS3 checklist steps: setup by one engineer and one head, a
Saturday test (a daily schedule with the same fire message, set a few minutes ahead, run on the
pilot node), and a
two-day check of child threads. DS3 is a checklist, not a spec.

## Owner decisions (2026-12-03, Roshan took every recommended answer)

1. **Two report turns.** Each child reports on its own, so a fire usually has two report turns.
   Recommended: one-line wait on the first, full brief on the last (DS-R116, DS-R117).
2. **Monday brief requests.** The design names one pair of requests. Recommended: the Monday
   brief asks for the team and the week, as in Fixed values.
3. **Fire marker.** A run cannot see its own source. Recommended: the fixed fire message marks
   the fire (skill text only, not a protocol).
4. **"After it answers, end your turn."** Recommended: the skill says to make both hand-offs,
   then end.
5. **Time and zone.** Recommended: fixed 9:30 / 9:00 India time for the pilot.
6. **Runs once late.** Recommended: pass `LATEST` even though it is the default (Q6).
7. **Child titles.** Recommended: put the date in the child thread title, as in Fixed values.
8. **`schedule_run_now`.** Left denied (design §5 lists no rule for it). The DS3 Saturday test
   uses a daily schedule set a few minutes ahead instead (a one-off schedule cannot hand off, VAM
   DS1 owner decision 3; noted at release 2026-12-03).
9. **Tag order.** Recommended: merge PR 25 as its own commit, then DS2; DS3 tags 1.0.0, then
   1.1.0, so each tag's index names itself.

## Spec changes

| date | requirement | class | approved by | PR | note |
|---|---|---|---|---|---|
| 2026-12-07 | DS-R102 | A | orchestrator (fast-track), under Roshan's fast-track instruction | memory M3 | memory M3 MP-R7: builtin:memory allow rule |
| 2026-12-07 | DS-R101 | A | orchestrator (fast-track), under Roshan's fast-track instruction | memory M3 | At 1.2.0 the description also changes (memory MP-R8: at least 12 words); the test now checks the other 1.0.0 fields and a description of 12 words or more. |
| 2026-12-07 | DS-R122 | A | orchestrator (fast-track), under Roshan's fast-track instruction | memory M3 | The ref moves to `squrell-pa-v1.2.0` (memory MP-R8); the tag is cut at release. |
| 2026-12-08 | DS-R102 | A | Roshan (thread "Fix ask colleague routing") | AC4 | Three ask-colleague rules on `ask` (ask-colleague AC4-R1). |
| 2026-12-08 | DS-R122 | A | Roshan (thread "Fix ask colleague routing") | AC4 | The ref moves to `squrell-pa-v1.3.0` (AC4-R4). |
| 2026-12-26 | DS-R104 | B | Roshan 2026-12-26 (today T0 spec) | today T0 | The routines skill moves to 1.0.1, and the agent also references `squrell-today` 1.0.0 (TD-R37). |
| 2026-12-26 | DS-R106 | B | Roshan 2026-12-26 (today T0 spec) | today T0 | The skill and its manifest name version 1.0.1. |
| 2026-12-26 | DS-R108 | B | Roshan 2026-12-26 (today T0 spec) | today T0 | When a schedule titled `Today` is on, the setup says that Today already covers the morning, and makes a daily start only if the person still wants both (TD-R17). |
| 2026-12-26 | DS-R122 | B | Roshan 2026-12-26 (today T0 spec) | today T0 | The ref moves to `squrell-pa-v1.7.0` (TD-R37). |
