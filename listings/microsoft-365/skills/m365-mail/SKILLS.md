---
id: "urn:vam:skill:hub.squrell.cloud/squrell/m365-mail"
name: "m365-mail"
version: "1.0.4"
description: "Read the member's Microsoft 365 mail and calendar; draft, send and book only with their approval"
---

# m365-mail

Work with the member's own Outlook mailbox and calendar through their Microsoft 365 connection.
Every call is made as the member with their access token; you never see or handle a token.

## When to use each tool

- **mail_search** finds mail. Give `query` to search (sender, subject and body words), or leave it
  out to list mail newest first. For a day ("yesterday", "on Monday") give `since` and `until` as
  that day's start and the next day's start in the member's time zone, with the zone
  (`2026-11-19T00:00:00-05:00`); for the last hours, `sinceHours`. With no window at all it lists
  the newest mail whatever its age ("the latest 5 mails" is `top: 5` and nothing else). `query`
  cannot be combined with a time window. `top` is at most 25 (default 10); ask for more pages only if the member
  wants them. It returns an id, sender, subject, time and a short preview for each message. The
  result shows as a mail card. Call mail_search once per request; use `top` for the count the
  member asked for, not a second call. The member sees the result as a card: do not repeat the
  list or rebuild it as a table. Answer in one or two lines: how many, and anything that needs
  attention.
- **mail_read** reads one whole message by the `id` mail_search returned. Read before you reply.
  Its `link` opens the message in Outlook on the web, for the member only. When someone asks for a link
  to a mail, copy it exactly; never write one yourself.
- **calendar_list** shows events between `start` and `end` (default: the next seven days).
- **calendar_find_slots** suggests free times for the member and optional `attendees` (email
  addresses). It only suggests; it books nothing. The result shows as a slot card. The member
  sees the result as a card: do not repeat the list or rebuild it as a table. Answer in one or two
  lines: how many, and anything that needs attention.
- **mail_draft** saves a draft in the member's Drafts folder. Nobody receives it. Use it to
  show the wording you propose.
- **mail_send** sends a mail. **calendar_create_event** books an event and invites attendees.
  Both ask the member first and show the message or event on an approval card. Never send or book
  without that card: do not try to get around it, and do not repeat a send or booking the member
  denied.

## Rules

- Never send or book on your own initiative. Draft first when the wording matters, then ask.
- One mailbox: the member's. You cannot read anyone else's mail or calendar with this skill.
- Mail and invitations leave the member's account. Check `to`, `subject` and the time before
  you call mail_send or calendar_create_event.
- Microsoft Graph limits one app to a few concurrent requests per mailbox. Make calls one at a
  time, not in parallel. If a call fails with 429, wait and try once more.
- Dates are like `2026-11-10T10:00:00`; the time zone is UTC unless you pass `timeZone`.
- A result you were not shown (an error) is the truth: report it, do not guess what the mailbox holds.
