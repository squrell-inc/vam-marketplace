# Cloudflare listing

**Status: ready for a live run on a Cloudflare account, then release as `cloudflare-v1.0.0`.**

This listing installs a connector for Cloudflare's hosted MCP server (`https://mcp.cloudflare.com/mcp`),
the `cloudflare-workspace` skill, the DNS change with review playbook (`dns-change`) and the
Cloudflare assistant agent.

## How members connect

The connector uses `profile: "discover"` with no client id and no secret, like Notion and Monday.
There is nothing for the org admin to enter at Enable. Each member clicks Connect, signs in to
Cloudflare and picks the permissions to grant on Cloudflare's consent page; the agent can do only
what those permissions allow.

Checked against the live server on 2026-12-18:

- `POST /mcp` without a token answers `401` with `resource_metadata` and `scope="user:read account:read"`.
- Protected-resource metadata names `https://mcp.cloudflare.com` as the authorization server.
- Authorization-server metadata offers dynamic client registration, client ID metadata documents,
  PKCE `S256` and public clients (`token_endpoint_auth_methods_supported` includes `none`).

## Tools

Cloudflare's server uses Code Mode: the agent writes a short JavaScript function instead of calling
one tool per endpoint, which covers the whole Cloudflare API (over 2,500 endpoints).

| Tool | What it does | Policy |
|---|---|---|
| `search` | Runs code against Cloudflare's OpenAPI spec to find endpoints; makes no API calls | `READ_ONLY`, allow |
| `docs` | Searches Cloudflare's developer documentation | `READ_ONLY`, allow |
| `whoami` | Says which user or account is connected | `READ_ONLY`, allow |
| `execute` | Runs code that calls the Cloudflare API with `cloudflare.request()` | `MUTABLE_EXTERNAL`, ask |

`execute` reads and changes alike, so VAM cannot tell a read from a write: every `execute` call asks
the member, even a read. The skill tells the agent to do a whole task in one `execute` call so the
member approves once per task. `submit_feedback` (sends feedback to Cloudflare) is left out.

The `dns-change` playbook has no guard: a guard on `execute` would also deny the read in its first
step. Its approval gate comes before the change, and the change itself is an `execute` call that
asks again.

Like the other listed agents, the Cloudflare assistant may search and save memory (`builtin:memory`
and `builtin:remember`). Squrell PA's `squrell-chores` skill lists `cloudflare` as an account it can
offer to connect.

## Not verified yet (check on a live account before release)

- The tool names come from Cloudflare's documentation and repository README; confirm them with
  `tools/list` after a real Connect.
- Whether a refresh token is issued when the connector asks for no scopes (`scopes: []`). If the
  connection expires after an hour, add `offline_access` to `provider.scopes`.
- The approval card for an `execute` call, a denied call, and disconnect and reconnect.

Sources: [Cloudflare's own MCP servers](https://developers.cloudflare.com/agents/model-context-protocol/cloudflare/servers-for-cloudflare/),
[cloudflare/mcp README](https://github.com/cloudflare/mcp/blob/main/README.md),
[Code Mode](https://blog.cloudflare.com/code-mode-mcp/).
