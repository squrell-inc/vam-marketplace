# Squrell marketplace for VAM

The marketplace that every VAM node trusts by default. It is a plain Git repository: an index
(`marketplace.json`) and, for each listing, the skills, agents and playbooks it installs. An org
admin enables a listing in VAM's Org settings; the node imports its artifacts at the listing's tag
and admits them read-only, marked as Squrell content.

| Listing | Installs |
|---|---|
| `microsoft-365` | the `m365-mail` skill (search, read, draft, send, calendar, free times), the Executive assistant agent, the Morning triage playbook. Needs the Microsoft 365 connector built into VAM. |
| `notion` | a connector for Notion's hosted MCP server (search and fetch run freely, creating pages asks first), the `notion-workspace` skill, the Publish meeting notes playbook, the Notion assistant agent. |
| `wetrack` | a connector for WeTrack's hosted MCP server at `https://wetrack.vithiit.com/api/mcp` (reads run freely, ticket, comment and sprint writes ask first), the `wetrack-workspace` skill, the File a ticket playbook, the WeTrack assistant agent. |
| `welead` | a connector for WeLead's hosted MCP server at `https://welead.vithiit.com/mcp` (reads run freely, lead, client, comment and approval writes ask first), the `welead-workspace` skill, the Create a lead playbook, the WeLead assistant agent. |
| `cornerstone` | a REST connector for Cornerstone OnDemand (admin enters portal label and Edge client id at Enable; reads run freely, writes ask first), the `csod-learning`, `csod-core-hr`, `csod-performance` and `csod-recruiting` skills, the Assign training playbook, the Cornerstone assistant agent. See [`docs/cornerstone-connector-contract.md`](docs/cornerstone-connector-contract.md). |
| `box` | a connector for Box's hosted MCP server at `https://mcp.box.com` with a client id and secret the org admin enters (needs VAM connectors Phase 5; read-only tools), the `box-documents` skill, the Answer from documents playbook, the Box assistant agent. See [`docs/listing-box.md`](docs/listing-box.md). |
| `monday` | a connector for Monday MCP at `https://mcp.monday.com/mcp` (reads run freely, item, update, column, board and workspace writes ask first), the `monday-workspace` skill, the Create a task playbook, the Monday Agent. See [`docs/listing-monday.md`](docs/listing-monday.md). |

Licence: Apache-2.0 (see `LICENSE`).

## How a node trusts it

The Squrell node ships with this URL preconfigured: `https://github.com/squrell-inc/vam-marketplace`.
Nothing is installed until an admin enables a listing, and enabling a listing does not enable its
connector: the admin does that in Org settings, Connectors, and each member signs in for themselves.
Nothing from this repository runs on a node outside the guest, and every tool declares exactly which
host, methods and paths it may reach through the member's connection; the node enforces that.

An admin can add other marketplaces by URL. Those show as "Unverified" and are limited by the node's
rules for non-Squrell content. This repository is the only one whose content is installed under the
`hub.squrell.cloud/squrell/` names.

## Layout

```
marketplace.json                      the index: name, publisherDomain, listings
listings/<listing>/skills/<name>/     SKILLS.md, manifest.json, tool entry points (Bun TypeScript), jigs/ cards
listings/<listing>/agents/<name>/     agent.json
listings/<listing>/playbooks/<name>/  playbook.json
listings/<listing>/connectors/<id>/   connector.json (a remote MCP server with OAuth discovery; not for built-in connectors)
tests/<skill>/                        Bun tests for a skill's tools, against recorded service answers
```

## Add a listing

New to VAM? Start with the worked example [`docs/reference-listing-notion.md`](docs/reference-listing-notion.md):
the Notion listing's connector, skill, playbook and agent, how to test, release and install it, and the
rules that trip people up.

1. Create `listings/<id>/` with its artifacts. Skills, agents and playbooks use the package layout of
   `vam catalog validate` (the same check the node runs when it imports them).
2. Add the listing to `marketplace.json`: `id`, `displayName`, `description`, the `connector` it needs
   (a URN, optional), its `artifacts` (each `kind` and `path`), a `ref` (the release tag, see below)
   and `requiresNode`. Optionally add `access` (see below).
3. Check it with a `vam` CLI: `vam catalog validate . --strict`.
4. Open a pull request. CI validates the whole repository (see below).

**`access` (optional).** `"access": { "default": { "visibility": "org" | "restricted", "mode": "everyone" | "open" | "approval" } }`
sets who may use the listing's agent on a node. Rules: `(restricted, everyone)` is refused; there is no
`admins` key, and unknown keys are rejected. The default is applied to the agent's policy on its first
install only. An update never overwrites what a node admin chose. When `access` is absent the default is
`(org, approval)`.

**Release rule.** Older VAM nodes reject unknown listing fields and stop reading the whole index. Do not
add `access` to any live listing until every node runs the VAM agent access release.

### Add an image listing

An `image` artifact is a recipe a node builds into a machine image (Vamfile Lite). Its directory is
`listings/<listing>/images/<name>/`:

- `image.json`: `urn` (`urn:vam:image:hub.squrell.cloud/squrell/<name>`), `version`, `description`,
  `from` (a `vam/*` image, or an image released by this marketplace), `runtimes`, `vm` (the least
  `minVcpu` and `minMemory` a run needs);
- `Vamfile`: the Lite recipe (`FROM`, `RUNTIME`, `PACKAGES`, `COPY`, `ENV`, `LABEL`, `VM`, `TEST`; no `RUN`);
- `Vamfile.lock` and `packages.txt`: written by `vam image lock <dir>`, never by hand. apt comes from
  Debian main through one `snapshot.debian.org` timestamp, checked against the signed `InRelease`; pip
  and npm entries must be pinned exactly and the lock adds their file hashes;
- `files/`: the sources of any `COPY`.

Run `vam image check <dir>` and `vam image lock <dir>` before the pull request. CI runs
`.github/scripts/image-checks.sh`: `vam image check`, a re-lock that must reproduce both generated files
byte for byte, and a Docker preview build of the apt packages (install the locked versions on
`debian:trixie` from the lock's snapshot, run `TEST`, diff the installed versions against
`packages.txt`). The runner is disposable; a node never builds from CI. The node builds the image in a
builder VM with no network, runs `TEST` in a fresh VM and admits the image only if the installed list
matches `packages.txt`.

**Release rule.** Older VAM nodes reject an artifact kind they do not know and stop reading the whole
index. Do not merge an `image` listing, and do not tag one, until every node runs the VAM release that
ships images. Set the listing's `requiresNode` to that release.

## Release a listing

A release is a per-listing tag named `<listing id>-v<major>.<minor>.<patch>` (`microsoft-365-v1.0.0`)
on the commit that holds exactly what the listing should install. The index at that commit names the
tag in the listing's `ref`. Nodes import a listing only at its `ref`; a branch is never installed,
and a tag that is moved is refused by nodes that already recorded it. Publish a new version by
changing the content and `ref` in a pull request, merging it, then tagging the merge commit with the
release workflow:

1. In Actions, open **release listing** and choose **Run workflow** on `main`. Enter the listing id
   and the version (`1.0.1`). Leave the commit empty to tag the head of `main`, or give the full SHA of
   the merge commit if more has been merged since.
2. Run it with **Dry run** checked first. It checks that the listing at that commit names
   `<id>-v<version>` as its `ref`, that the commit is on `main`, that the tag does not exist and that
   the version is above the listing's last release, then runs the full validation (`validate.yml`)
   on that commit. Nothing is created.
3. Run it again with **Dry run** unchecked. After the same checks, the run waits for an approver of
   the `release` environment (the `CODEOWNERS` owners; you cannot approve your own run, and
   administrators cannot skip the approval). On approval it creates the lightweight tag on that commit
   and checks that it points there.

The workflow never moves, overwrites or deletes a tag. If a tag is wrong, release a new version.
Release tags (`*-v*`) are protected by a repository ruleset: they cannot be updated or deleted by
anyone, and only the release workflow creates them. Maintainers may still create a test tag for a
private pre-release import on a side branch (see Contributing).

## CI

`.github/workflows/validate.yml` runs on every pull request and tag push, and the release workflow
(`.github/workflows/release.yml`) calls it on the commit it is about to tag, because a tag created by
the workflow does not start a tag-push run. It builds `vam-cli` at a pinned ref of the public VAM
repository, then:

The pinned ref is the VAM image lane head (`a3da4bc`, VAM #254), which knows the `image` kind. Move it to
the VAM release commit before merging, and in a pull request whenever a new node release changes the
rules.

- runs `vam catalog validate --strict` and `vam connector validate --strict` (the listing rules the node
  applies at install: bindings, hosts, the connector file) on the repository. The one accepted warning
  is `calendar_find_slots` being READ_ONLY while it POSTs (Graph's `findMeetingTimes` is a POST that
  only suggests times); any other finding fails the run;
- runs `vam connector test` on each listing's `tests/connector-test.json`, offline, behind the node's
  egress screen. A remote MCP listing (notion, wetrack, welead) is checked and has nothing to run.
  microsoft-365 has no test file: its connector is built into the node, and `vam connector test` checks
  only a connector the listing ships; its tools are covered by the Bun tests;
- for each listing, checks that its `ref` tag exists, that the index at the tag names that tag, and
  that the repository at the tag validates (a `ref` whose tag is not created yet is noted, not an error,
  on a branch or pull request; on a tag push it is an error). A tag made before the Phase 7 node may
  lack `tests/connector-test.json`; that one warning is accepted at a tag, because a tag cannot change.
  The current tree still has to pass it;
- runs `.github/scripts/image-checks.sh` on every `image` artifact (see "Add an image listing");
- runs the Bun tests for the skills (`bun test tests`).

The workflow needs no secrets, so it also runs on pull requests from forks.

## Mirror for an air-gapped node

The node reads this repository over HTTPS. To run without reaching GitHub, mirror it
(`git clone --mirror https://github.com/squrell-inc/vam-marketplace`, then push the mirror to an
internal Git server that serves HTTPS), keep the tags, and in Org settings, Marketplace, add the
mirror's URL. A marketplace added by URL shows as "Unverified" and is subject to the node's rules for
non-Squrell content; the content and tags are identical, so listings install the same way.

## Contributing

Changes to `microsoft-365` go through a pull request reviewed by the owners in `CODEOWNERS`. Do not
create release tags by hand: use the release workflow, and never move or delete a tag. A test tag
for a private pre-release import (for example `notion-v0.1.0` on a side branch) is allowed; a
maintainer creates it by hand, and it is never reused on `main`.
