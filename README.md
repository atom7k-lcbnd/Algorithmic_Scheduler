# 📅 Planner — local-first day/week scheduling tool


A single-user planner that turns a **ranked list of tasks** — each with recurrence rules, time
budgets, and availability windows — into an optimized daily or weekly schedule.
Runs entirely on your machine. Stores data in one local JSON file. No account, no cloud,
no network access required.

---

## ✨ Features

| Feature | Details |
|---|---|
| **Deterministic scheduler** | Places tasks by priority into your free time; honors compulsory/optional budgets, fixed times, placement windows, floating tasks, breaks, restricted areas, and pinned blocks |
| **Session splitting** | Long tasks can be split across multiple non-contiguous slots in a single day |
| **Cross-midnight windows** | Tasks like "sleep" can span midnight (e.g. 23:00 → 07:00) |
| **Recurrence rules** | Daily · specific weekdays · every-N days or weeks · *N*th weekday of month (e.g. 1st & 3rd Thursday) |
| **Flags & sub-flags** | Color-coded categories with priority ordering; sub-flags add a second layer of grouping |
| **Drag-to-reorder** | Reorder the task priority list with drag-and-drop (mouse or keyboard) |
| **Restricted areas** | Block recurring or one-off time ranges from being scheduled (meetings, commutes, etc.) |
| **Four views** | Day · Week · Tasks · Settings |

---

## 🖥️ Views

### 📅 Day view
A 24-hour calendar grid on the left and an ordered task list on the right.
- Navigate between days with **‹ Prev** / **Next ›** or jump back to today.
- Click **✦ Optimize** to run the scheduler and fill the day.
- Unavailable time is dimmed; breaks appear as overlays; restricted areas show a diagonal-stripe pattern.
- If any tasks can't fit, an **⚠ unscheduled** badge appears — expand the right panel to see why.

### 📆 Week view
A 7-column mini-grid (Mon–Sun) with a weekly agenda panel on the right.
- Click any day column to jump directly to that day's detail view.
- **✦ Optimize week** runs the scheduler for all seven days in one click.
- The agenda panel lists every block across the week, grouped by day, with total durations.

### ✅ Tasks view
A ranked priority list on the left, a full task editor on the right.
- **Drag** rows to reorder (the rank number updates immediately).
- Click **+ New** to open a blank draft — nothing is saved until you click **Save**.
- Abandoning a new task (switching to another task or hitting Cancel) discards it cleanly without leaving a ghost entry.

#### Task editor fields
| Field | Description |
|---|---|
| **Title** | Display name shown in the calendar and lists |
| **Flag / Sub-flag** | Category and sub-category for color and grouping |
| **Active** | Inactive tasks are dimmed and skipped by the scheduler |
| **Recurrence** | When this task appears (daily, weekdays, every-N, Nth weekday) |
| **Schedule type** | `floating` — place anywhere in the window · `window` — restrict to a time range · `fixed` — pin to an exact start time |
| **Time budget** | Compulsory minutes (always scheduled) + optional minutes (scheduled if time allows) |
| **Split mode** | Whether a session can be split into smaller chunks across the day |
| **Subtasks** | Ordered sub-items, each with their own time budget; placed sequentially |

### ⚙️ Settings view
Configure the inputs the scheduler uses every time it runs.

| Section | What you configure |
|---|---|
| **Availability** | Per-weekday on/off toggle, daily window (start → end), named breaks |
| **Flags** | Color, name, and default priority order for each category |
| **Sub-flags** | Named sub-categories nested under each flag |
| **Restricted areas** | Named time blocks (with optional recurrence) that the scheduler always leaves empty |

---

## 🧠 How the scheduler works

The scheduler (`src/scheduler/optimize.ts`) runs a deterministic, priority-ordered pass:

1. **Build free slots** — subtract breaks, restricted areas, and already-pinned blocks from the availability window.
2. **Place fixed tasks** — tasks with a fixed start time are placed first (they pin a slot regardless of priority).
3. **Place windowed tasks** — tasks constrained to a time window are placed in priority order within their allowed range.
4. **Place floating tasks** — remaining tasks fill free slots in priority order, earliest-first.
5. **Rescue pass** — windowed tasks that couldn't fit their full compulsory time get a second attempt with relaxed constraints.
6. **Optional time** — after all compulsory budgets are placed, leftover slots are offered to tasks in priority order for their optional minutes.

Session splitting (when enabled on a task) lets a single task's budget be spread across multiple
disjoint free slots rather than requiring one contiguous block.

---

## 🚀 Getting started

```bash
npm install
npm run dev        # start the dev server, then open the printed localhost URL
```

### All scripts

```bash
npm run dev        # dev server with hot reload (the only mode that persists data)
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally (also persists data)
npm test           # run the scheduler unit tests (Vitest)
npm run lint       # fast lint pass (Oxlint)
```

---

## 💾 How data is stored

Everything is persisted to **`data/planner.json`** via a small middleware defined in
`vite.config.ts` (the `/api/store` endpoint):

- **GET `/api/store`** — read the current planner state (tasks, schedules, settings).
- **POST `/api/store`** — overwrite the planner state (called on every save action).

The `data/` folder is git-ignored, so your personal planner data is never committed.

> [!IMPORTANT]
> Persistence requires the Vite middleware. The app **must** be run via `npm run dev` or
> `npm run preview`. Serving the static `dist/` folder with a generic static server will
> load a blank seed on every refresh and never save anything.

---

## ⌨️ Keyboard shortcuts

| Key | Action |
|---|---|
| **Tab** / **Shift+Tab** | Move focus between interactive elements |
| **Enter** or **Space** | Activate a focused button, task row, calendar block, or week-column |
| **Drag** (mouse/touch) | Reorder tasks in the priority list |
| **Arrow keys** | Move focus within the drag-and-drop list (accessibility) |

---

## 🔒 Security & privacy

- The server binds to **localhost only** by default — it is **not reachable from other machines** on your network.
- `/api/store` validates the `Host` and `Origin` headers on every request and rejects anything that is not a loopback address. This blocks DNS-rebinding and CSRF-style writes while the dev server is running.
- The endpoint accepts a maximum of **5 MB** per POST and validates that the body is well-formed JSON before touching the file.
- There is **no authentication**. Do **not** expose the server to your network (e.g. via `vite --host`) without adding authentication — anyone on the network could otherwise read or overwrite your planner data.

---

## 🛠️ Tech stack

| Layer | Technology |
|---|---|
| UI framework | React 19 |
| Language | TypeScript 6 |
| Build tool | Vite 8 |
| Drag-and-drop | @dnd-kit/core + @dnd-kit/sortable |
| Date utilities | date-fns |
| Tests | Vitest |
| Linter | Oxlint |
| Persistence | Local JSON file via Vite middleware |
