---
feature: pages
code: PP
lane: claude/project-thread-v7et9u (into main; the Pages lanes are released and cleaned up)
phase: PP1
title: Squrell PA 1.4.0 makes pinnable Blocks cards
status: approved
approved_by: Roshan
approved_at: 2026-12-10
approval_note: PP-R7/R8 on Roshan's "Fix both" (2026-12-10). Roshan chose "Both" (PA listing update now, harness pages lane later) in thread "Find why Squrell PA writes React instead of pages", 2026-12-10.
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
- `app` pages (handlers, actions), `delete_file` and `run`.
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

## Spec changes

| requirement | class | change |
|---|---|---|
| DS-R102 / AC4-R1 | A | eleven rules become fifteen (PP-R1) |
| DS-R104 | A | the agent also references `squrell-pages` 1.0.0 (PP-R2) |
| DS-R120 | A | the listing ships a second skill (PP-R2) |
| DS-R122 / AC4-R4 | A | ref moves to `squrell-pa-v1.4.0` (PP-R5), then `squrell-pa-v1.4.1` (PP-R8) |
| PP-R2 | A | skill moves to 1.0.1 in 1.4.1 (PP-R8) |
