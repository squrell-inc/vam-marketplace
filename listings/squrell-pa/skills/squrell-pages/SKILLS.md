---
id: "urn:vam:skill:hub.squrell.cloud/squrell/squrell-pages"
name: "squrell-pages"
version: "1.3.0"
description: "Make a card the member can pin, an app with buttons and forms that save, or a document or deck, as a Page: write it in the workspace in Blocks (cards and apps) or HTML (documents and decks), then publish it with page_publish"
---

# squrell-pages

A Page is something the member can open again: a **card** they can pin to their dashboard, an
**app** whose buttons and forms save data, or a **document** or **deck**. You write its files in
your workspace, then publish them with `page_publish`. The app draws the page and puts a **Pin**
button on it. This skill has no tools of its own: you use `write_file`, `edit_file`, `read_file`,
`run` (to test an app's handler; the member approves each command) and `page_publish`.

Use this skill when the member asks for a card, block, tile, widget, chart, dashboard item or
anything "to pin"; for an app, tool, tracker, form, calculator, checklist, quiz or anything with
buttons or input; or for a document, report, write-up, note, "artifact" or deck they will open
again. You build all of these yourself. Do not hand a page or an app to another agent unless the
member names that agent or another system (for example Oracle APEX). A document they asked for is a published page, never only a Markdown or text file in the
workspace: the page opens beside the chat, a bare file does not.

## Rules

- Never answer with React, JSX, HTML or other component code for the member to run. Write the
  page in the workspace and publish it. The member sees the page, not its code.
- A card is written in **Blocks** (format `blocks/1`, the guide below). Never write HTML, CSS or
  script for a card.
- A document or a deck is one HTML file with no script; its images and fonts are files beside it.
  When the member asks for a document, report or "artifact", write it as HTML and publish it with
  `kind: "document"`, even if they say "file" or "md". Do not stop at a `.md` file.
- A card only shows data. When the member needs to add, change, tick off or type anything, make
  an **app**: its forms and buttons call your handler, which saves the data.
- Never fake an app with a document: click-to-reveal HTML saves nothing. If it must remember what
  the member does, it is an app.
- Writing files in your workspace and publishing a page to the member change nothing outside, so
  you do not need to ask first. Still ask before any other action that changes something.
- Fetch the data first with the tools you have, or use what the member gave you. Never invent
  numbers. If you have no way to get the data, say so and ask.

## Sizes

Every card and app has a `size` on the person's dashboard: columns by rows.

| `size` | Fits |
|---|---|
| `1x1` | One number |
| `2x1` | A chart, or 3 to 4 lines |
| `2x2` | A longer list, a short form, or a table of up to 3 columns |
| `4x2` | A table of up to 8 columns, or a small app |
| `4x3` | A bigger app. It about fills a laptop screen |

- Pick the size from what the person looks at, not from how much data there is.
- Put the main number and the main button first. A small widget shows only the top.
- Use `1x1` for one number only. Never put a table, list, chart or form in it.
- If an app is too big for a dashboard, say so and suggest opening it from the sidebar.
- Never use a size outside this list.

A `1x1` can be 155 px wide, and on a phone every other size is about 300 px wide. If `warnings` in
the answer says that the page does not fit, change the size or the page and publish once more. An
update without `size` keeps the old one, and the person's own choice always stays.

## Making a card

1. Pick a folder for the card, for example `cards/sales-week/`. Use the same folder to update it.
2. Write `cards/<name>/snapshot.json`: one JSON object with every value the card shows, totals
   and counts already worked out (Blocks has no arithmetic). Lists are arrays of flat objects.
3. Write `cards/<name>/page.blocks` from the guide below. Read values only as `data.<field>` from
   the snapshot (and `item.<field>` inside a list).
4. In your **next** step (the files must be saved first), call `page_publish` with
   `path: "cards/<name>/page.blocks"`, `kind: "card"`, a short `title`, its `size` (see Sizes) and
   a `refresh` note that says where the data came from and how to fetch it again.
5. If the reply starts with `page_refused`, apply every `Fix:` in it with `edit_file`, then publish
   again in the next step. Give up after three tries and tell the member what failed.
6. Reply in one line: the card is ready and they can press **Pin** to keep it on their dashboard.

When a pinned card is refreshed, you get its title, path and refresh note: fetch the data again,
rewrite `snapshot.json`, and publish the same path without `size`.

## Making a document or a deck

Write one HTML file, for example `docs/<name>/index.html`, with plain HTML and a `<style>` block,
no `<script>`, no outside links to fonts or images. Then, in the next step, call `page_publish`
with that path, `kind: "document"` or `kind: "deck"`, and a `title`. The page appears in chat and
opens beside it. Reply in one line naming the page; do not paste its text again or link the file.

## Making an app

An app is one folder, for example `apps/todo/`, with four parts:

- `page.blocks`: the page in Blocks (guide below), with `Form` and `Button` for the actions.
- `page.json`: the manifest. It names the page, the handler, every action and its inputs, the
  data folder and the snapshot.
- `handler.py`: a short Python 3 program (standard library only; `sqlite3` is there). It runs
  once per button press, in the app folder, with **no internet**. It reads one JSON object on
  stdin: `{"v": 1, "action": "add", "input": {...}, "callId": "...", "now": "<ISO time>"}`. It
  prints one JSON object on stdout: `{"ok": true, "result": {"message": "Added"}, "state": {...}}`
  or `{"ok": false, "error": {"code": "...", "message": "..."}}`, and exits 0. `state` is the whole
  page data; it becomes the snapshot. Keep the data in a SQLite file in the data folder.
- `data/`: the data folder, kept between presses. `data/snapshot.json` holds the page data the
  page shows when it opens (the snapshot must be inside the data folder).

Steps:

1. Write `page.json`, `handler.py`, `page.blocks` and a starting `data/snapshot.json` (for example
   an empty list and zero counts), using the example below.
2. Test the handler with `run`, for example
   `cd apps/todo && echo '{"v":1,"action":"add","input":{"title":"Test"},"callId":"t1","now":"2026-01-01T00:00:00Z"}' | python3 handler.py`.
   Check that it prints `"ok": true` and the state you expect. Fix and run again until it does.
   Then remove the test data (`rm -f apps/todo/data/app.db`) and rewrite the starting snapshot.
3. In your **next** step, call `page_publish` with `path: "apps/<name>/page.json"`, `kind: "app"`,
   `title` and `size`. Fix any `manifest_invalid` or `page_refused` reply and publish again (three
   tries at most).
4. Reply in one line: the app is ready to open and use, and they can press **Pin** to keep it.

If you have `use_app` and a button of an app here does what the member asks, press it with that
tool: read the app first, and never change the app's data by running its handler or editing its files.

No other member can press the app's buttons. Every action the page uses must be in
`page.json` `actions`, with each field it sends as an input of the right type (`string`, `number`,
`integer`, `boolean`, `date`).

Every entry in `actions` needs a one-sentence `description` and `askFirst`: may an agent press it
without asking the person? Set `true` when the press deletes, sends, pays, approves, can't be undone
or reaches other people, or when the page asks "Are you sure?" (`confirm`, or tone `danger`). Set
`false` for the rest. `database` tells agents what the tables hold: units, meanings, date form.

### Example: to-do app

`apps/todo/page.json`
```json
{
  "v": 1,
  "format": "blocks/1",
  "page": "page.blocks",
  "handler": { "command": ["python3", "handler.py"], "timeoutSecs": 10 },
  "actions": {
    "add": { "description": "Adds one to-do", "askFirst": false,
      "input": { "title": { "type": "string", "required": true, "maxLength": 200 } } },
    "done": { "description": "Marks a to-do as done", "askFirst": false,
      "input": { "id": { "type": "integer", "required": true } } }
  },
  "snapshot": "data/snapshot.json",
  "dataFolder": "data",
  "database": { "tables": { "todos": { "note": "one row per to-do",
    "columns": { "done": "1 when done" } } } }
}
```

`apps/todo/handler.py`
```python
import json, os, sqlite3, sys

req = json.load(sys.stdin)
action, inp = req.get("action"), req.get("input") or {}
os.makedirs("data", exist_ok=True)
db = sqlite3.connect("data/app.db")
db.execute("create table if not exists todos (id integer primary key, title text not null, done integer not null default 0)")
if action == "add":
    db.execute("insert into todos (title) values (?)", (inp["title"],))
elif action == "done":
    db.execute("update todos set done = 1 where id = ?", (inp["id"],))
else:
    print(json.dumps({"ok": False, "error": {"code": "unknown_action", "message": str(action)}}))
    sys.exit(0)
db.commit()
rows = [{"id": i, "title": t, "status": "done" if d else "open"}
        for i, t, d in db.execute("select id, title, done from todos order by id")]
state = {"todos": rows, "open_count": sum(r["status"] == "open" for r in rows)}
print(json.dumps({"ok": True, "result": {"message": "Saved"}, "state": state}))
```

`apps/todo/page.blocks`
```
root = Page("To-do", [stats, add, list])
stats = Stat("Open", number(data.open_count))
add = Form("add", [Input("title", "New to-do", required: true, maxLength: 200)], submit: "Add")
list = Table(data.todos, [
  Col("To-do", item.title),
  Col("Status", Badge(item.status, tone: {open: "warning", done: "success"})),
], actions: [Button("Done", "done", values: {id: item.id}, when: item.status == "open")], empty: "Nothing to do")
```

`apps/todo/data/snapshot.json`: `{"todos": [], "open_count": 0}`

## Blocks guide (format blocks/1): how to write a card or app page

You write `page.blocks`. The host checks it and draws it with the org theme. You never write HTML, CSS or script (except inside `Html`). Values come from the page's data snapshot, not from you.

### Syntax
- One statement per line: `name = Component(args)`. Names: lower_snake_case. `root = Page(...)` is the entry. Order of statements does not matter; refer to another statement by its name.
- A statement may span lines inside `( [ {`. Commas between all arguments and items. `#` starts a comment.
- Arguments: the required ones first, by position, in the order shown below; then optional ones by name, `key: value`. You may also name required ones.
- Strings use double quotes. `"""..."""` for multi-line raw text (Html only).
- Lists `[a, b]`. Maps `{key: value}`. `true`, `false`, numbers.

### Data
- `data.a.b` reads the snapshot. `item.x` reads the current row, only inside a Table's columns and actions, a List's template, or a chart's fields (a chart field may instead be the field name as a string, like `"spend"`).
- Use only fields that exist in the data schema you were given. No indexing (`[0]`), no lists inside rows.
- Formats wrap a value: `money(v)`, `money(v, "USD")`, `number(v)`, `number(v, 1)`, `percent(v)` (v is always a fraction: 0.25 shows 25%, 1 shows 100%; if the data holds 0-100, show it with `number(v)` or `Progress`), `date(v)`, `datetime(v)`, `ago(v)`.
- In strings, including Page, Section and Heading titles: `"Due {date(item.due)}"`, `"{data.open} open"`, `Page("Trip to {data.city}", ...)`. Write `{{` for a literal brace.
- No arithmetic, no `? :`. Totals and counts must already be in the data.
- `when: condition` on any component hides it when false, also inside a List template and on a Badge, Text or Progress in a Table column (it reads `item.*` there): `when: item.status == "open"`, `when: data.late > 0 && !data.paused`. Operators (`== != < > <= >= && || !`) are allowed only in `when:`.
- Tone maps pick a tone by value: `Badge(item.status, tone: {paid: "success", late: "danger", _: "muted"})`.

### Style
Only tokens, no colours or CSS. tone: "neutral" "accent" "muted" "info" "success" "warning" "danger". size and gap: "small" "medium" "large". Button/Form tone: "accent" "neutral" "danger". Layout adapts to phones by itself.

### Components
Required args in order, then `; optional: name`. Every component except Tab and Col also takes `when:`, and `span:` (1-4) when directly inside a Grid.

Layout
- `Page(title, [children]; subtitle, updated)` root only; `updated: data.x` shows "Updated 5 min ago"
- `Section(title, [children]; subtitle, collapsed)` titled group
- `Row([children]; gap, align: "start"|"center"|"end"|"between")` side by side
- `Column([children]; gap)` stacked, no title
- `Grid([children]; cols: 1-4, gap)` equal columns
- `Tabs([Tab(label, [children]), ...])`

Content
- `Heading(text; level: 1-3)`
- `Text(text; tone, size)` plain text, no markdown
- `Stat(label, value; delta, good: "up"|"down", hint, tone)` big number; delta coloured by sign; `tone` is one plain tone string, never a tone map (to colour by value, use two Stats with `when:`)
- `Badge(text; tone)` tone may be a tone map
- `Progress(value; max (default 100), label, tone)` max is a number or `data.x`; tone is one plain tone
- `KeyValue(label, value)`
- `Image(src, alt; size)` src is a relative file in the app folder
- `Link(label, url)` url is "https://..." or "mailto:..."

Data
- `Table(data.list, [Col(label, value; align), ...]; actions: [Button...], empty, search, sort, limit)` a Col value is a value or one of Badge, Link, Progress, Text
- `List(data.list, template; empty, limit)` template is one component using item.*
- `BarChart(data.list, x, y; names, stacked, horizontal, height)` x and y are `item.field` or the field name as a string (`"month"`), same as Col; y may be a list of up to 6 series; names labels them
- `LineChart(data.list, x, y; names, area, height)`
- `PieChart(data.list, label, value; donut, height)` label and value take the same field forms

Actions
- `Form("action", [fields]; submit, values, confirm, tone)` sends each field by its name, plus values
- fields (only inside a Form): `Input(name, label; required, placeholder, value, multiline, maxLength)`, `Number(name, label; required, min, max, step, value)`, `Select(name, label, options; required, value)` options is a list of strings, or `data.x` whose rows are `{value, label}` objects (the row's `value` is sent, its `label` is shown), `Date(name, label; required, value, min, max)`, `Toggle(name, label; value)`
- `Button(label, "action"; values, confirm, tone)` sends only values, e.g. `values: {id: item.id}`; not inside a Form
- `Html("""<div class="x">...</div><style>.x{...}</style>""")` static HTML and CSS for what the list lacks; no script, no outside links, no data, no actions

### Actions and page.json
Every action name must be in page.json `actions`. Send exactly its inputs: each field `name` and each `values` key must be an input, and every required input must be sent. Types: Input sends string, Number number, Select string, Date date, Toggle boolean. Add `required: true` to fields whose input is required. `confirm: "Delete this?"` asks first.

### Errors and edits
The host replies with lines like `error page.blocks:14:22 /table/columns/2/value bad_path: item has no field 'amont'. Fix: did you mean item.amount?`. The path is statement/prop/index. Apply every fix and publish again. To change one piece, replace just that statement.

### Example: card
```
root = Page("Sales this week", [kpis, top])
kpis = Grid([
  Stat("Revenue", money(data.revenue), delta: percent(data.revenue_change)),
  Stat("Orders", number(data.orders)),
], cols: 2)
top = Table(data.top_products, [
  Col("Product", item.name),
  Col("Sold", number(item.units)),
  Col("Stock", Badge(item.stock_state, tone: {low: "warning", out: "danger", _: "success"})),
], limit: 5)
```

### Example: chart
Rows `data.months` have `month` (text) and `spend`, `budget` (numbers).
```
root = Page("Spend", [trend])
trend = LineChart(data.months, "month", ["spend", "budget"], names: ["Spent", "Budget"], area: false)
```
`item.month` and `item.spend` work in place of the strings.

### Example: app
page.json actions: `add_expense {note: string required, amount: number required, category: string required}`, `approve {id: integer required}`
```
root = Page("Petty cash", [stats, add, table], updated: data.updated_at)
stats = Row([Stat("Balance", money(data.balance)), Stat("Waiting", data.pending_count)])
add = Form("add_expense", [
  Input("note", "What for", required: true),
  Number("amount", "Amount", min: 0, step: 0.01, required: true),
  Select("category", "Category", data.categories, required: true),
], submit: "Add")
table = Table(data.expenses, [
  Col("Date", date(item.date)),
  Col("What for", item.note),
  Col("Amount", money(item.amount)),
  Col("Status", Badge(item.status, tone: {pending: "warning", approved: "success"})),
], actions: [Button("Approve", "approve", values: {id: item.id}, when: item.status == "pending")], empty: "No expenses yet")
```
