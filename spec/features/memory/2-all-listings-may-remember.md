---
feature: memory
code: ME (ME2 uses ME-R200 to ME-R299)
lane: feat/assistant
phase: ME2 (size S)
title: All eight listings may search and save memory
status: verified
verified_at: 2026-12-27, on the lane; the versions are settled again at the release (ME-R206)
approved_by: Roshan, with the settled text and one release with the lane
approved_at: 2026-12-27T09:29:04Z
owner_page: https://claude.ai/artifact/Jv3jwnkKMRKsRPk9gufH1P
design: VAM design/memory-every-agent.md on feat/assistant (approved by the owner, 2026-12-27), sections 5 and 8; https://claude.ai/artifact/6ZY32AncQ8WbEBRP6c2sta
depends_on_specs:
  - VAM spec/features/memory/4-memory-broker.md (the tool `remember`)
  - VAM spec/features/memory/5-personal-and-space.md (the tool `memory`, kinds `personal` and `space`)
tracker: VAM .cursor/workstreams/assistant.md (made at the lane's first /build)
repos:
  - vam-marketplace   # the only one
new_routes: []
changed_routes: []
new_tool_rules:
  - "`builtin:memory` and `builtin:remember` on `allow`, for all eight agents (design, section 5)"
locked_decisions_relied_on:
  - An agent uses memory only if its own rules allow `builtin:memory` (looking up) and `builtin:remember` (saving). All eight marketplace agents get both (design, section 5).
  - Memory is per person and agent. A fact told to one agent isn't seen by another until "About you" (ME3).
  - Memory holds only what a person said. A run with no person in the chat can't save (locked rules of `vam.memory`).
---

# ME2: All eight listings may search and save memory

Read against vam-marketplace `main` `a3a172d` and VAM `v0.1.0-rc.10` (`efda8648`). Tried: the 15 new rules in a copy of the repository, with the
released rc.10 `vam`. `catalog validate` and `connector validate` gave the same findings as before the change. No node was started.

| Word | Meaning |
|---|---|
| The eight | Executive assistant, Notion assistant, WeTrack assistant, WeLead assistant, Cornerstone assistant, Box assistant, Monday Agent, Squrell PA |
| The two rules | `{ "target": "builtin:memory", "decision": "allow" }` and `{ "target": "builtin:remember", "decision": "allow" }` |
| Memory service | VAM's `vam.memory`, which an operator installs with `vam node init --broker memory` |

## Intent

Today only Squrell PA may look things up in memory, and none of the eight may save. After this phase each of them can keep what you tell it, and find
it again in a later chat.

## Out of scope

- Any change in VAM or Squrell App. Replacing and really deleting facts (ME1), "About you" (ME3), memories beside your message (ME4).
- New versions of the skills, playbooks and connectors. Descriptions, access and `requiresNode` of the listings.
- Agents that people or companies write themselves. Their authors add the two rules.
- Agents in listings that are not on `main` yet.

## The settled sentence

Two short sentences in the `systemInstructions` of all eight. They go beyond the design. The owner approved them on 2026-12-27.

> Saving to your own memory is allowed and needs no question first: if you have the remember tool, keep a preference or a correction that the member states. VAM shows a card when one is needed.

In Squrell PA they stand before "Finish with task_complete.", in the others at the end. They are needed because the instructions say "ask the member before you take any action that changes something" (Squrell PA), "Never create, change, comment, delete or move anything without the approval card" (WeTrack) and "You can only read: you cannot upload, change, move, share or delete anything" (Box). VAM's own text says only what may be saved, not that no question is needed.

## Requirements

`memory` is the new `tests/memory/listings.test.ts`, and `listing` is `tests/squrell-pa/listing.test.ts`. They read the files, so they prove what an
agent may do and is told, not what a model does with it.

**ME-R200** WHEN the agent of any of the eight listings is read THE SYSTEM SHALL have exactly one rule for `builtin:memory` and exactly one for `builtin:remember`, both `allow`. That is 15 new rules, because Squrell PA already has the first.
Proves: `memory` "all eight agents may search and save". Status: met

**ME-R201** WHEN the agents are compared with `main` before this phase THE SYSTEM SHALL have no other difference than the new rules and the settled text: every older rule keeps its target and decision, and the default stays `deny`.
Proves: a comparison of the eight `agent.json` files in the build, field by field, with its output in the pull request; `memory` "the default stays deny"; `listing` "the assistant has exactly the ... tool rules" and the rule count in `today.test.ts`, both one higher. Status: met

**ME-R202** WHEN the instructions of any of the eight are read THE SYSTEM SHALL have the settled text once, word for word. Every other sentence is unchanged (ME-R201).
Proves: `memory` "saving needs no question first". Status: met

**ME-R203** WHEN the README is read THE SYSTEM SHALL say that all listed agents may search and save memory, that this works only on a node with the memory service, with the command that installs it, and that without it the agents work as before.
Proves: `memory` "the README says what memory needs". Status: met

**ME-R204** WHEN the repository is checked with the released rc.10 `vam` (`catalog validate .` and `connector validate .`) THE SYSTEM SHALL give no finding that the commit before didn't give. Cornerstone is included, although the workflow leaves it out.
Proves: by hand in the build, both outputs compared and recorded in the tracker. The release workflow checks again with its own older `vam` (`19eb9b0`), which takes any built-in tool name in a rule (read in its code). Status: met

**ME-R205** WHEN the real listings are installed on a local node built from `v0.1.0-rc.10`, with the mock model, THE SYSTEM SHALL behave like this:

| Case | What happens |
|---|---|
| A member's chat with each of the eight | `memory` and `remember` are offered. A saved preference gives no card, and a new chat with the same agent finds it |
| The same search with another of the eight | Finds nothing |
| A run that no person started: a schedule, a hand-off from Squrell PA, a report | A save is refused with `memory_scope_refused:`, a search works |
| A node without the memory service | `remember` isn't offered, `memory` has no kind `personal` or `space`, and the run ends well |

Proves: by hand, recorded in the tracker. VAM's own scenarios hold the rules in general: `the-assistant-recalls-a-personal-preference-in-a-new-thread`, `memory-kinds-are-absent-without-the-memory-broker`. Status: met

**ME-R206** WHEN the change is merged to `main` THE SYSTEM SHALL name in each of the eight `ref`s the next free version of that listing at that moment, above its last release tag. This spec fixes no number.
Proves: `memory` "every listing has a new version" (each `ref` differs from the one at `a3a172d`); the release workflow refuses a version that is not above the last tag. The two tests that hold Squrell PA's tag (`listing` and `today.test.ts`) get the number chosen at the merge. Status: met on the lane, and checked again at the release: another change of Squrell PA may take the number first

## Nodes and order

Checked by hand at the release and written in its pull request.

**The new rules are safe on nodes that still run rc.10. They don't wait for a node update.** Both tools and the text about them are in rc.10 (read in the
released code). In rc.6 to rc.9 too.

| Listing | Can go out when |
|---|---|
| The seven others | Any time after the merge, if the version holds nothing else that needs a newer node |
| Squrell PA | The same. Only what else its version holds can make it wait: widget sizes, Chores and pins each need a newer node |

- **Squrell PA's number.** Other pieces also wait for one: the Today follow-up, widget sizes, Chores, pins, and the assistant part of this lane. Whichever is merged first takes the next number, and the later ones move.
- **Limits on rc.10**, until nodes have ME1: the ones that VAM's docs name for the memory service (no `replaces`, no erase, and unused facts expire). Nothing breaks.
- **Who gets it.** New workspaces after an admin updates the listing. An existing one keeps its version until `vam space upgrade <space>`. So a Today workspace that is already running doesn't change.
- **Eight releases.** The release workflow makes one tag at a time, and each needs the yes of another owner in `CODEOWNERS`.

## Not proven by these tests

That a real model saves at the right moments, and only what the member said. In the prompt this is an instruction, not a lock; VAM asks first only after
text it flagged as suspicious. The paid test of ME7 is the first look at real answers.

## Cost

The two tools and their text add about 4,000 characters, so roughly 1,000 tokens, to each request of the seven, and about half of that to Squrell PA
(counted from the source, not measured).

## Delivery

- `feat/assistant` in vam-marketplace is cut from `main`. This phase is built there before the lane takes in Chores, so that the change can also be used alone.
- One wave: the tests first, then the eight agents and the README. No CI on the lane; `bun test tests` and the checks of ME-R204 and ME-R205 run in the thread.
- When the lane takes in Chores, the rule count goes up by one more, and the settled text also goes into `AFTER` in `chores.test.ts`, which pins Squrell PA's whole text.

## Answers

Roshan, 2026-12-27: yes to both.

1. **All eight get the settled text.**
2. **The listings go out with the lane's one release**, together with ME1. They could go out alone on rc.10, but don't.

## Spec changes

Changes to older specs, all from this phase.

| Date | Requirement | Class | Approved by | PR | Note |
|---|---|---|---|---|---|
| 2026-12-27 | DS-R102, TD-R37 | B | the owner, in the design (section 5) | #51 | Squrell PA has one more rule, `builtin:remember` |
| at the merge | DS-R122, TD-R37 | A | | #51 | The next free version |
| 2026-12-27 | ME-R200 to R206 | A | none needed; told to the coordinator | #51 | The lane took in Chores first, because OA1 waited for it. This phase was built on a branch cut before that, so it can still be used alone |
| 2026-12-27 | CH-R300, CH-R301, CH-R320 | B | the owner, with this spec | #51 | When Chores comes in: one more rule, and the settled text |
| 2026-12-30 | ME-R203 | B | pending review of the pull request | #38 | The new Cloudflare assistant gets the two rules and the settled text, so that "All listed agents" in the README stays true. The test checks it beside the eight, without ME-R206 |
