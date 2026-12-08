---
feature: ask-colleague
code: AC
lane: claude/project-thread-1kchyw (into main; the ask-colleague lane is released and cleaned up)
phase: AC4
title: Squrell PA listing gets the ask-colleague tools
status: approved
approved_by: Roshan
approved_at: 2026-12-08
design: VAM design/ask-colleague.md (section 4 built-in tools, section 7 row "New vamd, old runtime image", section 9 row AC4)
new_routes: []
changed_routes: []
locked_decisions_relied_on:
  - VAM design section 4: ask_person, request_reply and request_decline are offered only with a rule of exactly `ask`; release refuses `allow`; vamd always shows the card.
  - VAM AC1 and AC2 (shipped in v0.1.0-rc.5): the tools, the mentions on POST /v1/runs and the host line "mentioned <person>".
  - Daily start DS-R102, DS-R122, DS-R127: fixed tool rules, release tag ref, no wording that rules out hand-offs.
---

# AC4: Squrell PA listing gets the ask-colleague tools

## Intent

Today a member tags @Avinash and asks Squrell PA to ask him something. Squrell PA 1.2.0 has no
rule for `builtin:ask_person`, so vamd never offers it the tool. The only way it has to reach
anyone is `delegate_run`, so it hands the job to another agent (seen: the Executive assistant)
and the person never gets the request. The recipient side has the same gap: without
`request_reply` and `request_decline` rules, a Squrell PA that receives a request cannot answer it.

AC4 ships Squrell PA 1.3.0 with the three tools on `ask` and one instruction line that says
when to use them. (The design named this release 1.2.0; the memory release used that number first.)

## Out of scope

- Any VAM or Squrell App code change. The tools, routes and cards shipped in rc.5.
- Agents that members built themselves. If one is a member's primary agent, its owner adds the
  `request_reply` and `request_decline` rules (and `ask_person` to ask others) on `ask`.
- Gating the listing by node version. `requiresNode` ignores pre-release suffixes, so `>=0.1.0`
  stays; the org updates to 1.3.0 only after every node runs the rc.5 vamd and guest image.

## Requirements

**AC4-R1.** WHEN the Squrell PA agent is read, THE SYSTEM SHALL hold exactly eleven tool rules:
the eight of DS-R102 plus `builtin:ask_person`, `builtin:request_reply` and
`builtin:request_decline`.
Proof: test "the assistant has exactly the eleven tool rules from the design (DS-R102, AC4-R1)".

**AC4-R2.** WHEN the agent is read, THE SYSTEM SHALL give each of the three tools the decision
`ask`, never `allow`, and name each only once.
Proof: test "the ask-colleague tools are on ask, never allow (AC4-R2)"; `vam catalog validate` (rc.5) passes.

**AC4-R3.** WHEN the member tags a person, THE SYSTEM SHALL tell the assistant to send that
person the request with `ask_person`, and to answer a colleague's request with `request_reply`
or `request_decline`, while keeping the hand-off line of MP-R1 and the DS-R127 wording rule.
Proof: test "the instructions send a tagged person's request with ask_person (AC4-R3)"; tests MP-R1 and DS-R127 still pass.

**AC4-R4.** WHEN the listing is released, THE SYSTEM SHALL name the release tag
`squrell-pa-v1.3.0` as its ref.
Proof: test "the listing names its 1.3.0 release tag (DS-R122, AC4-R4)".

**AC4-R5.** WHEN an org on rc.5 updates to 1.3.0 and a member tags a colleague, THE SYSTEM SHALL
offer `ask_person` and show the member the approval card naming that colleague, with no
`delegate_run` call.
Proof: manual check on a node with `vam people <name>`, `vam run --mention <userId>`, and the
approval card (a test colleague, not a real request), recorded on the PR.

## Spec changes to daily start

| requirement | class | change |
|---|---|---|
| DS-R102 | A | eight rules become eleven (AC4-R1) |
| DS-R122 | A | ref moves to `squrell-pa-v1.3.0` (AC4-R4) |
