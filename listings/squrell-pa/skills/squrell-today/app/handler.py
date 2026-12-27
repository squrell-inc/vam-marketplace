"""Today: one press of a button. Reads one JSON object on stdin, prints one on stdout.

One transaction for each press: all of it is saved, or nothing. Days are days in India.
"""
import json
import os
import re
import sqlite3
import sys
from datetime import date, datetime, timedelta

DB = "data/today.db"
INDIA = timedelta(hours=5, minutes=30)
OWN = "you"  # the person's own items; every other source is one that an agent reports for
# The list when the schedule has none: the two default lines of the skill.
DEFAULT_SOURCES = (
    {
        "name": "wetrack",
        "agent": "WeTrack assistant",
        "urn": "urn:vam:agent:hub.squrell.cloud/squrell/wetrack-assistant",
        "kind": "tickets",
        "look_for": "my tickets that are overdue, due within two working days, waiting for me, or high priority in"
        " the current sprint. One NOTE with the days left in the sprint and how many of my tickets are open",
    },
    {
        "name": "mail",
        "agent": "Executive assistant",
        "urn": "urn:vam:agent:hub.squrell.cloud/squrell/executive-assistant",
        "kind": "messages",
        "look_for": "mail that waits for my answer or action. One NOTE for each of today's meetings, with start and"
        " end in India time",
    },
)
DEFAULT_NAMES = {source["name"] for source in DEFAULT_SOURCES}
MOST_SOURCES = 6
MOST_AGENTS = 4
SOURCE_NAME = re.compile(r"[a-z0-9-]{1,20}")
AGENT_ID = re.compile(r"urn:vam:agent:[^\s|]{1,186}")
KINDS = ("messages", "tickets")
MOST_OPEN = 10
MOST_OPEN_OWN = 20
# Joined items take the first of these states that one of them has.
OPEN = ("working", "waiting", "later", "todo")
FIRST_SHOWN = 7
WORKDAYS_TO_ANSWER = 3
LIMITS = {"title": 100, "why": 160, "next": 160, "reason": 160, "on": 100, "agent": 60, "look_for": 300}
SOURCE_ID = re.compile(r"[A-Za-z0-9_\-=+/.:#]{1,200}")
LINK = re.compile(r"https://[^\s<>\"]+")
# A mail's link opens only Outlook on the web. Any other address may come from the mail's own text.
MAIL_LINK = re.compile(r"https://outlook\.(office\.com|office365\.com|live\.com|office365\.us|cloud\.microsoft)/[^\s<>\"]+")
CHAT_NAME = 100
UNSEEN = re.compile(
    "[\x00-\x1f\x7f-\x9f\xad\u061c\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb"
    "\U000e0000-\U000e03ff]"
)

# Table: columns. A column that an older database lacks is added when it is opened.
TABLES = {
    "items": {
        "item": "integer primary key",
        "source": "text not null",
        "source_id": "text",
        "title": "text not null",
        "why": "text not null default ''",
        "due": "text",
        "link": "text not null default ''",
        "next": "text not null default ''",
        "state": "text not null default 'todo'",
        "position": "integer",
        "same_as": "integer",
        "waiting_on": "text not null default ''",
        "back_on": "text",
        "closed_at": "text",
        "closed_day": "text",
        "close_reason": "text not null default ''",
        "undo": "text",
    },
    "events": {
        "id": "integer primary key",
        "at": "text not null",
        "day": "text not null",
        "item": "integer",
        "source": "text",
        "what": "text not null",
        "who": "text not null",
    },
    "meta": {"key": "text primary key", "value": "text"},
}
# What a tap changes, and so what an undo puts back.
STATE_FIELDS = ("state", "waiting_on", "back_on", "closed_at", "closed_day", "close_reason")


class Refused(Exception):
    def __init__(self, code, message):
        super().__init__(message)
        self.code = code


def bad(message):
    return Refused("bad_value", message)


# ---- values ----------------------------------------------------------------------------------


def text(values, name, at="", required=False):
    """A text on one line, or '' when it was left out."""
    raw = values.get(name)
    if raw is None:
        raw = ""
    if not isinstance(raw, str):
        raise bad(f"{at}{name} must be a text")
    clean = " ".join(re.sub(r"[\x00-\x1f\x7f]", " ", raw).split())
    if required and not clean:
        raise bad(f"{at}{name} is missing")
    if len(clean) > LIMITS[name]:
        raise bad(f"{at}{name} has {len(clean)} characters, at most {LIMITS[name]} fit")
    return clean


def day_value(values, name, at=""):
    raw = values.get(name)
    if raw is None or raw == "":
        return None
    try:
        if not isinstance(raw, str) or len(raw) != 10:
            raise ValueError
        return date.fromisoformat(raw).isoformat()
    except ValueError:
        raise bad(f"{at}{name} must be a day as YYYY-MM-DD, or left out") from None


def source_part(row, name, at):
    """A text of a source line, kept as it came: the line must read the same in the schedule."""
    raw = row.get(name)
    if not isinstance(raw, str) or not raw.strip():
        raise bad(f"{at}{name} is missing")
    if len(raw) > LIMITS[name]:
        raise bad(f"{at}{name} has {len(raw)} characters, at most {LIMITS[name]} fit")
    if "|" in raw or len(raw.splitlines()) > 1 or re.search(r"[\x00-\x1f\x7f]", raw):
        raise bad(f"{at}{name} must be on one line, without the sign |")
    return raw


def read_sources(raw):
    """The list of sources as it is saved, or the first fault in it."""
    if not isinstance(raw, list) or not raw:
        raise bad("sources must have at least one source")
    if len(raw) > MOST_SOURCES:
        raise bad(f"sources has {len(raw)} rows, at most {MOST_SOURCES} sources fit")
    names, agents, sources = set(), set(), []
    for n, row in enumerate(raw, 1):
        at = f"row {n}, "
        if not isinstance(row, dict):
            raise bad(f"{at}a source needs name, agent, urn, kind and look_for")
        name, urn, kind = row.get("name"), row.get("urn"), row.get("kind")
        if not (isinstance(name, str) and SOURCE_NAME.fullmatch(name)):
            raise bad(f"{at}name must be 1 to 20 small letters, digits or -")
        if name == OWN:
            raise bad(f"{at}{OWN} is the person's own and can't be in the list")
        if name in names:
            raise bad(f"{at}{name} is in the list twice")
        agent = source_part(row, "agent", at)
        if not (isinstance(urn, str) and AGENT_ID.fullmatch(urn)):
            raise bad(f"{at}urn must be an agent's id, such as urn:vam:agent:..., at most 200 characters")
        if kind not in KINDS:
            raise bad(f"{at}kind must be messages or tickets")
        look_for = source_part(row, "look_for", at)
        names.add(name)
        agents.add(urn)
        if len(agents) > MOST_AGENTS:
            raise bad(f"{at}this is one agent too many, at most {MOST_AGENTS} agents fit")
        sources.append({"name": name, "agent": agent, "urn": urn, "kind": kind, "look_for": look_for})
    return sources


def label(source):
    """What the page calls a source. It needs no list, so items of a dropped source keep it."""
    if source == "wetrack":
        return "WeTrack"
    words = source.replace("-", " ")
    return words[:1].upper() + words[1:]


def chat_name(item, title):
    """The name of the chat about an item. The button that opens it takes at most 100 characters, as JavaScript
    counts them, and none that can't be seen."""
    name = " ".join(UNSEEN.sub("", f"{item}. {title}").split())
    if len(name.encode("utf-16-le", "ignore")) > 2 * CHAT_NAME:
        name = name.encode("utf-16-le", "ignore")[: 2 * (CHAT_NAME - 1)].decode("utf-16-le", "ignore").rstrip() + "…"
    return name


def next_workday(day):
    day += timedelta(days=1)
    while day.weekday() > 4:
        day += timedelta(days=1)
    return day


def workdays_after(first, last):
    """How many workdays lie after `first`, up to and with `last`."""
    count = 0
    while first < last:
        first += timedelta(days=1)
        count += first.weekday() < 5
    return count


def nice(day):
    day = date.fromisoformat(day)
    return f"{day:%a} {day.day} {day:%b}"


# ---- the list --------------------------------------------------------------------------------


class Today:
    def __init__(self, db, now, who):
        self.db = db
        self.now = now
        self.who = who
        at = datetime.fromisoformat(now.replace("Z", "+00:00")).replace(tzinfo=None)
        self.day = (at + INDIA).date()

    def rows(self, sql, *args):
        return self.db.execute(sql, args).fetchall()

    def sources(self):
        """The saved list, or the default two."""
        saved = self.rows("select value from meta where key = 'sources'")
        return json.loads(saved[0][0]) if saved else DEFAULT_SOURCES

    def save_sources(self, sources):
        # As plain text, so that a full list fits one answer of a question.
        self.db.execute(
            "insert or replace into meta values ('sources', ?)", (json.dumps(sources, ensure_ascii=False),)
        )

    def event(self, what, item=None, source=None):
        self.db.execute(
            "insert into events (at, day, item, source, what, who) values (?, ?, ?, ?, ?, ?)",
            (self.now, self.day.isoformat(), item, source, what, self.who),
        )

    def change(self, item, **fields):
        names = ", ".join(f"{name} = ?" for name in fields)
        self.db.execute(f"update items set {names} where item = ?", (*fields.values(), item))

    def find(self, item, at=""):
        found = self.rows("select * from items where item = ?", item)
        if not found:
            raise bad(f"{at}there is no item {item}")
        return found[0]

    def group(self, row):
        """The item and all items joined with it, the shown one first."""
        head = row["same_as"] or row["item"]
        return self.rows(
            "select * from items where item = ? or same_as = ? order by item != ?, item", head, head, head
        )

    def move(self, row, what, undo=None, **fields):
        """Gives an item, and those joined with it, a new state. Only a person's tap can be undone."""
        fresh = dict(zip(STATE_FIELDS, ("todo", "", None, None, None, "")))
        for member in self.group(row):
            self.change(member["item"], **{**fresh, **fields}, undo=undo)
            self.event(what, member["item"], member["source"])

    def close(self, row, what, state, reason="", undo=None):
        self.move(
            row,
            what,
            undo=undo,
            state=state,
            closed_at=self.now,
            closed_day=self.day.isoformat(),
            close_reason=reason,
        )

    def open_count(self, source):
        return self.rows(
            "select count(*) from items where source = ? and state in ('working', 'waiting', 'todo', 'later')", source
        )[0][0]

    def most_open(self, source):
        return MOST_OPEN_OWN if source == OWN else MOST_OPEN

    # ---- the assistant's buttons

    def set_sources(self, values):
        sources = read_sources(values.get("sources"))
        self.save_sources(sources)
        return {"message": "Sources: " + ", ".join(label(source["name"]) for source in sources)}

    def new_day(self, values):
        # The round follows the schedule's text: a schedule without a list means the default two.
        if values.get("sources") is None:
            self.db.execute("delete from meta where key = 'sources'")
        else:
            self.save_sources(read_sources(values["sources"]))
        today = self.day.isoformat()
        back = self.rows(
            "select * from items where state = 'later' and back_on <= ? and same_as is null", today
        )
        for row in back:
            self.move(row, "back")
        self.event("new_day")
        for source in self.sources():
            self.event("source_asked", source=source["name"])
        return {"message": f"The day has started. {len(back)} came back from Later.", "back": len(back)}

    def add(self, values):
        if self.who == "person":
            return self.add_own(values)
        source = values.get("source")
        if not source or not isinstance(source, str):
            raise bad("source is missing: send it with the items in rows")
        if source != OWN and source not in {listed["name"] for listed in self.sources()}:
            raise bad(f"{source} is not a source of this list")
        if any(values.get(name) for name in ("title", "why", "due")):
            raise bad("send the items in rows, not in title, why and due")
        rows = [
            self.read_row(row, f"row {n}, ", source) for n, row in enumerate(values.get("rows") or [], 1)
        ]
        counts = {"added": 0, "updated": 0, "kept_closed": 0}
        left_out = []
        for row in rows:
            known = row["source_id"] and self.rows(
                "select * from items where source = ? and source_id = ?", source, row["source_id"]
            )
            outcome = self.update(known[0], row) if known else self.insert(source, row)
            if outcome == "full":
                left_out.append(row["source_id"] or row["title"])
            else:
                counts[outcome] += 1
        if source != OWN:
            self.event("source_updated", source=source)
        message = f"{label(source)}: {counts['added']} added, {counts['updated']} updated"
        if left_out:
            message += f". {len(left_out)} left out, because {self.most_open(source)} are open"
        return {"message": message, **counts, "left_out": left_out}

    def read_row(self, row, at, source):
        source_id = row.get("source_id") or None
        if source_id is None and source != OWN:
            raise bad(f"{at}source_id is missing")
        if source_id is not None and not (isinstance(source_id, str) and SOURCE_ID.fullmatch(source_id)):
            raise bad(f"{at}source_id may hold only letters, digits and _ - = + / . : #, at most 200")
        link = row.get("link") or ""
        if link and not (isinstance(link, str) and len(link) <= 300 and LINK.fullmatch(link)):
            raise bad(f"{at}link must start with https:// and have at most 300 characters")
        if source == "mail" and not MAIL_LINK.fullmatch(link):
            link = ""
        return {
            "source_id": source_id,
            "title": text(row, "title", at, required=True),
            "why": text(row, "why", at),
            "due": day_value(row, "due", at),
            "link": link,
            "next": text(row, "next", at),
        }

    def insert(self, source, row):
        if self.open_count(source) >= self.most_open(source):
            return "full"
        cursor = self.db.execute(
            "insert into items (source, source_id, title, why, due, link, next) values (?, ?, ?, ?, ?, ?, ?)",
            (source, row["source_id"], row["title"], row["why"], row["due"], row["link"], row["next"]),
        )
        self.event("added", cursor.lastrowid, source)
        return "added"

    def update(self, old, row):
        if old["state"] == "dropped":
            return "kept_closed"
        # What the source left out this time stays, except the due day: a day can be taken away. A mail's
        # link goes too, since the older one opens an older mail.
        taken = ("due", "link") if old["source"] == "mail" else ("due",)
        new = {name: value for name, value in row.items() if value or name in taken}
        if old["state"] == "done":
            new_due = row["due"] and row["due"] != old["due"]
            # A message listed again on a later day needs the person again. A ticket may just be still open.
            kind = next((s["kind"] for s in self.sources() if s["name"] == old["source"]), None)
            written_again = kind == "messages" and old["closed_day"] < self.day.isoformat()
            if not (new_due or written_again):
                return "kept_closed"
            if self.open_count(old["source"]) >= self.most_open(old["source"]):
                return "full"
            # It comes back alone: what it was joined with stays closed, and no undo reaches across.
            for member in self.group(old):
                if member["same_as"] and old["item"] in (member["item"], member["same_as"]):
                    self.event("separated", member["item"], member["source"])
                    self.change(member["item"], same_as=None)
                self.change(member["item"], undo=None)
            self.change(old["item"], **new, same_as=None, position=None)
            self.move(self.find(old["item"]), "reopened")
            return "added"
        if any(old[name] != value for name, value in new.items()):
            self.change(old["item"], **new)
            self.event("updated", old["item"], old["source"])
        return "updated"

    def clear(self, values):
        rows = []
        for n, row in enumerate(values.get("rows") or [], 1):
            at = f"row {n}, "
            rows.append((self.find(row.get("item"), at), text(row, "reason", at, required=True)))
        closed = 0
        for row, reason in rows:
            if self.find(row["item"])["state"] in OPEN:
                self.close(row, "cleared", "done", reason)
                closed += 1
        return {"message": f"{closed} closed", "closed": closed}

    def sort(self, values):
        rows = []
        for n, row in enumerate(values.get("rows") or [], 1):
            at = f"row {n}, "
            position = row.get("position")
            if position is not None and not (type(position) is int and position > 0):
                raise bad(f"{at}position must be a whole number from 1")
            item = self.find(row.get("item"), at)["item"]
            joined = row.get("same_as")
            if joined is not None and self.find(joined, at)["item"] == item:
                raise bad(f"{at}item {item} can't be the same as itself")
            rows.append((item, joined, position, text(row, "next", at)))
        closed = []
        for item, joined, _, _ in rows:
            if joined is not None:
                self.join(self.find(item), self.find(joined))
        for item, _, position, step in rows:
            old = self.find(item)
            if old["state"] not in OPEN:
                closed.append(item)
                continue
            new = {name: value for name, value in (("position", position), ("next", step)) if value}
            if any(old[name] != value for name, value in new.items()):
                self.change(item, **new)
                self.event("sorted", item, old["source"])
        self.note_shown()
        message = "The list is sorted"
        if closed:
            message += ". Already closed: " + ", ".join(map(str, closed))
        return {"message": message[:200], "already_closed": closed}

    def join(self, row, other):
        """Shows `row` as part of `other`. A closed item is left as it is."""
        moving, head = self.group(row), self.group(other)[0]
        if head["item"] == moving[0]["item"] or not {row["state"], head["state"]} <= set(OPEN):
            return
        furthest = min((moving[0], head), key=lambda r: OPEN.index(r["state"]))
        for member in moving:
            self.change(member["item"], same_as=head["item"])
        for member in self.group(head):
            self.event("joined", member["item"], member["source"])
            self.change(member["item"], **{name: furthest[name] for name in STATE_FIELDS}, undo=None)

    def note_shown(self):
        """Notes, once a day, which items with a next step stand among the first ones."""
        today = self.day.isoformat()
        for head in self.heads("todo")[:FIRST_SHOWN]:
            if not head["next"]:
                continue
            # A joined item counts for the source that reported it, not as the person's own.
            shown = next((m for m in self.group(head) if m["source"] != OWN), head)
            if not self.rows(
                "select 1 from events where item = ? and what = 'shown' and day = ?", shown["item"], today
            ):
                self.event("shown", shown["item"], shown["source"])

    def begin(self, values):
        how = values.get("how")
        if how not in ("suggested", "other"):
            raise bad("how must be suggested or other")
        row = self.open_item(values)
        if row["state"] == "working":
            return {"message": f"Item {row['item']} is already started"}
        self.move(row, f"started_{how}", state="working")
        return {"message": f"Item {row['item']} is started"}

    def wait(self, values):
        on = text(values, "on", required=True)
        row = self.open_item(values)
        self.move(row, "waiting", state="waiting", waiting_on=on)
        return {"message": f"Item {row['item']} waits for {on}"}

    def open_item(self, values):
        row = self.find(values.get("item"))
        if row["state"] not in OPEN:
            raise Refused("already_closed", f"item {row['item']} is already closed")
        return row

    # ---- the person's buttons

    def add_own(self, values):
        if values.get("source") or values.get("rows"):
            raise Refused("wrong_presser", "Only the assistant may send source and rows. Fill in the form.")
        row = {
            "source_id": None,
            "title": text(values, "title", required=True),
            "why": text(values, "why"),
            "due": day_value(values, "due"),
            "link": "",
            "next": "",
        }
        if self.insert(OWN, row) == "full":
            raise Refused(
                "list_full", f"{MOST_OPEN_OWN} of your own items are open, so this one was not added: {row['title']}"
            )
        return {"message": "Added", "item": self.rows("select max(item) from items")[0][0]}

    def before_tap(self, row):
        """The state that an undo of this tap brings back, for the item and those joined with it."""
        return json.dumps({m["item"]: {name: m[name] for name in STATE_FIELDS} for m in self.group(row)})

    def done(self, values):
        row = self.open_item(values)
        self.close(row, "done", "done", undo=self.before_tap(row))
        return {"message": "Done"}

    def not_task(self, values):
        row = self.open_item(values)
        self.close(row, "not_task", "dropped", undo=self.before_tap(row))
        return {"message": "Off the list for good"}

    def later(self, values):
        row = self.open_item(values)
        if row["state"] != "todo":
            raise Refused("not_now", f"Later works only for an item that is still to do, and {row['item']} is not")
        back = next_workday(self.day).isoformat()
        self.move(row, "later", undo=self.before_tap(row), state="later", back_on=back)
        return {"message": f"Back on {nice(back)}"}

    def undo(self, values):
        row = self.find(values.get("item"))
        if not row["undo"]:
            raise Refused("no_undo", f"There is nothing to undo on item {row['item']}")
        for item, fields in json.loads(row["undo"]).items():
            self.change(int(item), **fields, undo=None)
            self.event("undone", int(item), self.find(int(item))["source"])
        return {"message": "Taken back"}

    # ---- the page

    def heads(self, *states):
        marks = ", ".join("?" * len(states))
        return self.rows(
            f"select * from items where same_as is null and state in ({marks})"
            " order by position is null, position, item",
            *states,
        )

    def shown(self, row):
        """One item as the page shows it."""
        group = self.group(row)
        # In the order of the list, then the dropped ones, then the person's own.
        listed = [source["name"] for source in self.sources()]
        sources = sorted(
            {m["source"] for m in group},
            key=lambda name: (name == OWN, listed.index(name) if name in listed else len(listed), name),
        )
        due = min((m["due"] for m in group if m["due"]), default=None)
        today = self.day.isoformat()
        return {
            "item": row["item"],
            "title": row["title"],
            "chat_name": chat_name(row["item"], row["title"]),
            "why": row["why"],
            "due": nice(due) if due else "",
            "flag": "" if not due or due > today else "Today" if due == today else "Overdue",
            "source": " and ".join(map(label, sources)),
            "next": row["next"],
            "link": next((m["link"] for m in group if m["link"]), ""),
        }

    def source_notes(self):
        """One text for each listed source that the last round asked and that has not reported since."""
        began = self.rows("select max(id) from events where what = 'new_day'")[0][0]
        if began is None:
            return []
        asked = {e["source"] for e in self.rows("select source from events where what = 'source_asked' and id > ?", began)}
        notes = []
        for source in (listed["name"] for listed in self.sources()):
            # A round of an older app did not note what it asked: it was always the default two.
            if source not in (asked or DEFAULT_NAMES):
                continue
            last = self.rows(
                "select max(id) as id, max(day) as day from events where what = 'source_updated' and source = ?", source
            )[0]
            if last["id"] is None:
                notes.append(f"{label(source)}: not updated yet")
            elif last["id"] < began:
                notes.append(f"{label(source)}: not updated since {nice(last['day'])}")
        return notes

    def state(self):
        todo = [self.shown(row) for row in self.heads("todo")]
        notes = self.source_notes()
        closed = self.rows(
            "select i.* from items i where same_as is null and closed_day = ? and state in ('done', 'dropped')"
            " order by closed_at desc, (select max(id) from events e where e.item = i.item) desc",
            self.day.isoformat(),
        )
        return {
            "day": nice(self.day.isoformat()),
            "updated_at": self.now,
            "source_notes": notes,
            "note_count": len(notes),
            "next_up": todo[:FIRST_SHOWN],
            "more": todo[FIRST_SHOWN:],
            "more_count": len(todo[FIRST_SHOWN:]),
            "moving": [
                {
                    **self.shown(row),
                    "status": "Waiting" if row["state"] == "waiting" else "Working",
                    "on": f"Waiting for {row['waiting_on']}" if row["waiting_on"] else "",
                }
                for row in self.heads("working", "waiting")
            ],
            "later": [{**self.shown(row), "back": f"Back on {nice(row['back_on'])}"} for row in self.heads("later")],
            "closed": [
                {
                    **self.shown(row),
                    "status": "Done" if row["state"] == "done" else "Not a task",
                    "reason": row["close_reason"],
                    "can_undo": bool(row["undo"]),
                }
                for row in closed
            ],
            "trial": self.trial(),
        }

    def trial(self):
        """The counts of the trial (TD-R35, OA-R9), for all sources but the person's own."""
        head_of = dict(self.rows("select item, coalesce(same_as, item) from items"))
        added, first_shown, history = set(), {}, {}
        # By the day of each round: the sources it asked, and those that reported before the next one.
        asked, reported, round_day = {}, {}, None
        for e in self.rows("select * from events order by id"):
            what, item = e["what"], e["item"]
            if what == "new_day":
                round_day = e["day"]
                asked.setdefault(round_day, set())
            elif what == "source_asked":
                asked[round_day].add(e["source"])
            elif what == "source_updated" and round_day:
                reported.setdefault(round_day, set()).add(e["source"])
            if e["source"] in (None, OWN) or item is None:
                continue
            past = history.setdefault(item, [])
            if what == "added":
                added.add(head_of[item])
            elif what == "shown":
                first_shown.setdefault(head_of[item], date.fromisoformat(e["day"]))
            elif what in ("started_suggested", "started_other", "cleared", "done", "not_task", "later"):
                past.append((e["id"], what))
            elif what == "undone":
                taps = [n for n, (_, name) in enumerate(past) if name in ("done", "not_task", "later")]
                if taps:
                    del past[taps[-1]]

        answers = dict.fromkeys(("started_suggested", "started_other", "done", "not_task", "cleared"), 0)
        # Joined items are one piece of work, with one answer: the first.
        answers_to = {}
        for item, past in history.items():
            answers_to.setdefault(head_of[item], []).extend(tap for tap in past if tap[1] != "later")
        waiting = 0
        for item, day in first_shown.items():
            answer = min(answers_to.get(item, ()), default=(0, None))[1]
            if answer:
                answers[answer] += 1
            elif workdays_after(day, self.day) >= WORKDAYS_TO_ANSWER:
                waiting += 1

        dropped = len({head_of[item] for item, past in history.items() if "not_task" in dict(past).values()})
        # A round of an older app did not note what it asked: it was always the default two.
        missed = sum(not (names or DEFAULT_NAMES) <= reported.get(day, set()) for day, names in asked.items())
        return {
            "shown": len(first_shown),
            "accepted": answers["started_suggested"],
            "changed": answers["started_other"],
            "did_yourself": answers["done"],
            "closed_at_source": answers["cleared"],
            "no_answer": waiting,
            "added": len(added),
            "not_task": dropped,
            "not_task_share": dropped / len(added) if added else 0,
            # The two names are from the first version, so that its last page still shows.
            "workdays": len(asked),
            "missed_mornings": missed,
        }


# ---- one press -------------------------------------------------------------------------------

ASSISTANT = ("set_sources", "new_day", "clear", "sort", "begin", "wait")
PERSON = ("done", "later", "not_task", "undo")


def open_database():
    os.makedirs(os.path.dirname(DB), exist_ok=True)
    db = sqlite3.connect(DB, isolation_level=None)
    db.row_factory = sqlite3.Row
    db.execute("begin immediate")
    for table, columns in TABLES.items():
        parts = ", ".join(f"{name} {kind}" for name, kind in columns.items())
        db.execute(f"create table if not exists {table} ({parts})")
        there = {row["name"] for row in db.execute(f"pragma table_info({table})")}
        for name, kind in columns.items():
            if name not in there:
                db.execute(f"alter table {table} add column {name} {kind}")
    db.execute("create unique index if not exists one_per_source on items (source, source_id)")
    return db


def press(request):
    action, values = request.get("action"), request.get("input") or {}
    kind = (request.get("by") or {}).get("kind")
    if action in ASSISTANT and kind != "agent":
        raise Refused("wrong_presser", f"Only the assistant may press {action}. Write to your assistant instead.")
    if action in PERSON and kind != "person":
        raise Refused("wrong_presser", f"Only the person may press {action}. Ask them to tap it in the Today app.")
    if action not in (*ASSISTANT, *PERSON, "add") or kind not in ("agent", "person"):
        raise Refused("unknown_press", f"This app does not know the press {action} by {kind}")
    db = open_database()
    try:
        today = Today(db, request["now"], kind)
        result = getattr(today, action)(values)
        state = today.state()
        db.execute("commit")
        return {"ok": True, "result": result, "state": state}
    finally:
        db.close()  # without a commit, nothing is saved


def main():
    try:
        answer = press(json.load(sys.stdin))
    except Refused as why:
        answer = {"ok": False, "error": {"code": why.code, "message": str(why)}}
    print(json.dumps(answer))


if __name__ == "__main__":
    main()
