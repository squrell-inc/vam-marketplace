# Cornerstone connector contract

Marketplace connector: `listings/cornerstone/connectors/cornerstone/connector.json`  
URN: `urn:vam:connector:hub.squrell.cloud/squrell/cornerstone`

This is an **HTTP / REST** connector (`profile: oauth` + `bindings`), not a remote MCP server. Skills call `{subdomain}.csod.com` over egress with `vamsec_cornerstone_csod`.

## What the admin enters at Enable today (marketplace file)

| UI field | Comes from |
|---|---|
| **Your Cornerstone portal** | `tenant` → admin types the label only (e.g. `acme` → `acme.csod.com`) |
| **Client ID** | `provider.client: "org"` → admin supplies at Enable |

Marketplace `profile: oauth` requires `clientSecret: none`, so **Enable does not ask for the Edge client secret** yet. Scopes are fixed in the connector file (not typed at Enable). Binding host is `{subdomain}.csod.com`.

## Scopes (fixed in connector.json)

Sent on the CSOD token request once the platform supports `client_credentials`:

`training:read`, `transcript:read`, `employee:read`, `ou:read`, `outype:read`, `approval:read`, `job:read`, `performancereview:read`, `goal:read`, `jobrequisition:read`, `jobapplicant:read`, `globalsearch:read`

## Member auth

| Actor | Authenticates how | Sees CSOD client secret? |
|---|---|---|
| **Every member** | VAM Log In or SSO Login | No |
| **Admin** | Same, then Org → Connectors → Cornerstone → Enable (portal + client id) | No (marketplace file has `clientSecret: none`) |

Members should **not** use Cornerstone Connect in the browser. CSOD Edge API does not support auth-code `/authorize` (that path 500s). A real Bearer needs **client_credentials** with client id + **secret**.

## Runtime for skills

- Placeholder: `vamsec_cornerstone_csod`
- Binding name: `csod`
- Host template: `{subdomain}.csod.com` (filled from Enable into `.vam/connector.json` → `hosts.csod`)
- Skills call HTTP REST via egress; never store client id or secret

## Platform follow-up (VAM — next)

Until VAM ships a built-in Cornerstone connector with `clientSecret: org_vault` and JSON `client_credentials` token obtain/refresh:

- Enable cannot store the Edge secret
- Skills will not get a usable CSOD Bearer from Connect

Target Enable after VAM: **portal + client id + secret**; scopes stay from the connector (or the built-in file); members = VAM login only; no CSOD Connect.

See [cornerstone-member-auth-plan.md](cornerstone-member-auth-plan.md), [cornerstone-connector-plan.md](cornerstone-connector-plan.md).
