---
feature: pages
code: PP
lane: claude/project-thread-v7et9u (into main; the Pages lanes are released and cleaned up)
phase: PP1
title: Squrell PA makes pinnable Blocks cards and apps (1.4.0 to 1.5.0)
status: approved
approved_by: Roshan
approved_at: 2026-12-10
approval_note: PP-R9 to R12 on Roshan's "Apps, run on ask" (2026-12-10). PP-R7/R8 on Roshan's "Fix both" (2026-12-10). Roshan chose "Both" (PA listing update now, harness pages lane later) in thread "Find why Squrell PA writes React instead of pages", 2026-12-10.
design: VAM design/page-protocol.md (Blocks for cards, HTML for documents and decks), design/pages-artifacts-dashboard.md (page_publish, Pin, refresh)
new_routes: []
changed_routes: []
locked_decisions_relied_on:
  - Pinned cards and app pages are written in Blocks; documents and decks stay HTML (Roshan, 2026-12-08 07:36Z).
  - page_publish is offered only through a rule on builtin:page_publish (VAM rc.6, artifacts-dashboard PG-R1).
  - Daily start DS-R102, DS-R122, DS-R127 and ask-colleague AC4: fixed tool rules, release tag ref, hand-off wording.
---

# PP1: Squrell PA 1.4.0 makes pinnable Blocks cards

## Intent

On rc.6 a member asked Squrell PA for a card to pin and got React code. Squrell PA 1.3.0 has
tools `default: deny` with no rule for `page_publish` or the file tools, so vamd never offers
them, and no agent is given the Blocks guide. PP1 gives the PA the four tools and an
instructions-only `squrell-pages` skill that carries the Blocks guide from VAM
`spec/page/blocks/reference.md` and the steps to write, publish, repair and offer Pin.

## Out of scope

- Any VAM or Squrell App code. page_publish, the Blocks compiler, Pin and refresh shipped in rc.6.
- A pages skill for every agent: that is the harness pages lane (feat/harness-pages). When it
  ships, the PA's own copy of the skill is removed in a later listing release.
- `delete_file`. (`app` pages and `run` were added in 1.5.0, PP-R9 to PP-R12.)
- Gating by node version: `requiresNode` ignores pre-release suffixes, so `>=0.1.0` stays; the org
  updates to 1.4.0 only after every node runs the rc.6 vamd and guest image.

## Requirements

**PP-R1.** WHEN the Squrell PA agent is read, THE SYSTEM SHALL hold the eleven rules of AC4-R1
plus `builtin:read_file`, `builtin:write_file`, `builtin:edit_file` and `builtin:page_publish`,
each on `allow`, and no rule for `delete_file` or `run`.
Proof: tests "the assistant has exactly the fifteen tool rules (DS-R102, AC4-R1, PP-R1)" and
"the file tools and page_publish are allowed, and nothing deletes or runs (PP-R1)".

**PP-R2.** WHEN the listing is read, THE SYSTEM SHALL ship the instructions-only skill
`squrell-pages` 1.0.0 and the agent SHALL reference it.
Proof: tests "the pages skill is instructions only and ships with the listing (PP-R2)" and
"the assistant references the routines and pages skills at 1.0.0 (DS-R104, PP-R2)".

**PP-R3.** WHEN the member asks for a card, block, tile or chart to pin, or a document or deck,
THE SYSTEM SHALL tell the assistant to load `squrell-pages` and publish with `page_publish`, and
never to answer with React or HTML code, keeping MP-R1, AC4-R3 and DS-R127.
Proof: test "the instructions send card asks to the pages skill and rule out component code (PP-R3)".

**PP-R4.** WHEN the skill is loaded, THE SYSTEM SHALL give the Blocks guide and the steps: write
`snapshot.json` and `page.blocks`, publish in the next step with `kind: "card"`, apply every fix
after `page_refused`, and tell the member to press Pin.
Proof: tests "the skill says how to write, publish and repair a Blocks card and offer Pin (PP-R4)"
and "the skill carries the Blocks guide from VAM (PP-R4)".

**PP-R5.** WHEN the listing is released, THE SYSTEM SHALL name the tag `squrell-pa-v1.4.0`.
Proof: test "the listing names its 1.4.0 release tag (DS-R122, AC4-R4, PP-R5)".

**PP-R6.** WHEN an org on rc.6 updates to 1.4.0 and a member asks Squrell PA for a card to pin,
THE SYSTEM SHALL publish a Blocks card that shows in chat with a Pin button, with no component code.
Proof: manual check on an rc.6 node, recorded on the PR.

**PP-R7.** (1.4.1) WHEN the member asks for a document, report, write-up or "artifact", THE SYSTEM
SHALL tell the assistant to publish it as a `document` page and not stop at a `.md` file, and to say
plainly that a card cannot save input.
Proof: tests "a document, report or artifact ask is published as a page, not left as a .md file (PP-R7)"
and "the skill says a card cannot save input and offers a showing card (PP-R7)".
Seen on rc.6 with 1.4.0: "draft an artifacts file" gave a `.md` link that opened the app in a new tab
(the app side is fixed in Squrell-App PR 97).

**PP-R8.** (1.4.1) WHEN the listing is released, THE SYSTEM SHALL ship `squrell-pages` 1.0.1,
reference it from the agent, and name the tag `squrell-pa-v1.4.1`.
Proof: tests "the listing names its 1.4.1 release tag (...PP-R8)" and "the pages skill is instructions
only and ships with the listing (PP-R2, PP-R8)".

**PP-R9.** (1.5.0) WHEN the agent is read, THE SYSTEM SHALL hold `builtin:run` on `ask`, so every
command the PA runs to test a handler waits for the member's approval.
Proof: tests "the assistant has exactly the eighteen tool rules (...PP-R9, UA-R40, UA-R58)" and "the file tools and
page_publish are allowed, run asks, and nothing deletes (PP-R1, PP-R9)".

**PP-R10.** (1.5.0) WHEN the member asks for an app, tool, tracker or form, THE SYSTEM SHALL tell the
assistant to build it with `squrell-pages` and not hand it to another agent unless the member names
that agent or another system, and that input needs an app, never a card or a document.
Proof: tests "an app ask is built by the PA, not handed off, unless the member names the agent
(PP-R10)" and "input goes to an app, never a card or a fake document (PP-R10)".
Seen on rc.6 with 1.4.1: "write an app" was delegated to the Oracle APEX agent; then a document with
click-to-reveal sections was made instead of an app.

**PP-R11.** (1.5.0) WHEN the skill is loaded, THE SYSTEM SHALL give the app folder (`page.blocks`,
`page.json`, `handler.py`, data folder with the snapshot inside), the handler stdin/stdout contract,
a test with `try_app` on a copy (`run` before UA-R58), and publish with `kind: "app"` and `path` naming `page.json`, with a to-do example
whose manifest follows VAM `app_manifest::validate` and whose actions are all declared.
Proof: tests "the skill gives the app folder, handler contract, test with try_app and publish steps
(PP-R11)" and "the to-do example manifest follows the page.json rules (PP-R11)". The example's
`page.blocks` passed VAM `vam_spec::blocks::check` (kind app) at main 6f0de04; the handler ran.

**PP-R12.** (1.5.0) WHEN the listing is released, THE SYSTEM SHALL ship `squrell-pages` 1.1.0,
reference it from the agent, and name the tag `squrell-pa-v1.5.0`. (Since 1.6.0: 1.2.0 and
`squrell-pa-v1.6.0`, VAM UA-R17. Since 1.8.0: AH-R320. Since 1.8.1: 1.4.0 and `squrell-pa-v1.8.1`; 1.8.0 changed the skill without a new
version, so a node with an earlier Squrell PA refused it.)
Proof: tests "the listing names its 1.8.1 release tag (...PP-R12)" and "the pages skill is
instructions only and ships with the listing (PP-R2, PP-R12)".

## Spec changes

| requirement | class | change |
|---|---|---|
| DS-R102 / AC4-R1 | A | eleven rules become fifteen (PP-R1) |
| DS-R104 | A | the agent also references `squrell-pages` 1.0.0 (PP-R2) |
| DS-R120 | A | the listing ships a second skill (PP-R2) |
| DS-R122 / AC4-R4 | A | ref moves to `squrell-pa-v1.4.0` (PP-R5), `squrell-pa-v1.4.1` (PP-R8), then `squrell-pa-v1.5.0` (PP-R12); `squrell-pa-v1.6.0` with VAM's agent-apps lane (UA-R17) |
| PP-R2 | A | skill moves to 1.0.1 in 1.4.1 (PP-R8), then 1.1.0 in 1.5.0 (PP-R12); 1.2.0 in 1.6.0 (UA-R17); 1.3.0 in 1.7.0 (UA-R58) |
| PP-R1 | B | `run` added on `ask` (PP-R9); Roshan chose "Apps, run on ask" (2026-12-10) |
| PP-R7 | A | "a card cannot save input" becomes "make an app" (PP-R10) |
| PP-R11, PP-R1 | B | the guide tests an app with `try_app` on a copy, not with `run`, and deletes no data; `builtin:try_app` on `allow` (VAM spec UA-R58; approved by the coordinator under Roshan's delegation, 2026-12-24 19:53Z) |
| PP-R11 | B | the to-do example gains `description` and `askFirst`, and the guide says when a button asks first (VAM `spec/features/agent-apps/1-button-settings.md`, UA-R17; approved with that spec, 2026-12-24) |
| PP-R11 | B | the to-do example gains `database`, the notes that tell an agent what the tables hold, and the guide has one sentence on it (VAM `spec/features/agent-apps/6-ask-the-data.md`, question 4; approved with that spec, 2026-12-24). A node without the feature ignores the key |
| DS-R102 / AC4-R1 | B | sixteen rules become seventeen: `builtin:use_app` on `allow` (VAM `spec/features/agent-apps/2-use-app.md`, UA-R40; approved with that spec, 2026-12-24). It only offers the tool: VAM still shows its card where the button or the chat asks for one. A node without the tool ignores the rule |
| PP-R4, PP-R11 | B | the guide gains a "Sizes" section, word for word as in VAM, and the card, refresh and app steps name `size` (Squrell App `spec/features/app-home/3-widget-sizes.md`, AH-R320; approved with that spec, 2026-12-26). Only for nodes with that phase: an older VAM refuses `4x2` |
| PP-R13 (new), PP-R2, PP-R4, PP-R7, PP-R11, PP-R12 | B | 2026-12-31, 1.9.0: the `squrell-pages` skill goes from the listing; the assistant loads VAM's own `vam-pages` guide, and what only the old skill said on dashboards and apps is in its instructions, at most 1 KB more (VAM `spec/features/full-apps/16-agents-write-them.md`, FA-R405). Needs a VAM with that phase (v0.1.0-rc.12). The tag is `squrell-pa-v1.9.0`. PP-R2, R4, R11 and R12, on the old skill, no longer apply |
