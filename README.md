# ToDoHi

ToDoHi is a full-stack productivity app designed as a daily execution companion. It combines tasks, planning, memo workflows, and motivational systems into one focused experience.

## Product Direction

ToDoHi is not intended to be a generic task tracker. It is designed to be:
- A daily workflow organizer
- A time-structure assistant
- A momentum and focus companion

The product philosophy is:
- Calm
- Structured
- Clear
- Motivating
- Personal

It should avoid enterprise-style complexity and help users execute their day intentionally.

## DailyPlanner Context

`DailyPlanner` (implemented in code as `Daily Plan` / `daily-plans`) is the execution layer of ToDoHi.

Important distinction:
- Tasks are core productivity objects (what must be done)
- DailyPlanner is the scheduling and execution layer (when and how work is done)

Example:
- Task: `Finish React Dashboard`
- DailyPlanner Session: `2:00 PM - 4:00 PM React Dashboard work block`

### Core DailyPlanner Goals
- Provide daily structure (morning/afternoon/evening/night or hourly timeline)
- Support time awareness (time blocks, duration, sequence)
- Reduce mental clutter through visual planning
- Reinforce momentum with realistic day execution

### ResetHour Alignment (Architecturally Critical)

DailyPlanner must align with ToDoHi reset-cycle logic.

A user day is defined by `resetHour`, not strict midnight. For example, if `resetHour=4`, the day window is `4:00 AM -> next day 3:59 AM`.

This must stay consistent across:
- Task deadlines
- Daily stats
- Repeat-task cycles
- Planner date/session handling

## Current Technical State

## Tech Stack

Frontend (`/frontend`):
- React 19 + TypeScript
- Vite 7
- React Router
- DnD Kit + hello-pangea/dnd
- Chart.js + react-chartjs-2
- Axios

Backend (`/backend`):
- Node.js + Express 5
- MongoDB + Mongoose
- JWT auth
- multer uploads
- node-cron scheduler
- express-rate-limit

## Monorepo Structure

- `backend/src/server.js`: app bootstrap, middleware, routes, scheduler startup
- `backend/src/models/`: Mongo models (`task`, `memo`, `dailyPlan`, `planHistory`, `user`, etc.)
- `backend/src/controllers/`: feature logic
- `backend/src/routes/`: API routing
- `backend/src/utils/`: scheduler, daily stats, helper modules
- `frontend/src/router/AppRouter.tsx`: route tree + protected routing
- `frontend/src/context/`: auth/todo/memo state layers
- `frontend/src/components/`: feature UI and modal systems
- `frontend/src/api/`: typed API clients
- `frontend/src/utils/`: domain utilities and pure helper logic

## Current Feature Modules

1. Authentication
- Register/login with JWT
- Protected `me` endpoint

2. Tasks
- CRUD + reorder + complete + repeat
- Deadline-aware failure flow

3. Daily Plan (DailyPlanner foundation)
- Create/fetch/edit/delete plan entries
- Update planned time
- Copy daily plan
- Mark day complete

4. Memo Board
- Memo CRUD
- Create memo from task
- Drag-and-drop layout with persisted positions

5. Quotes
- Categories
- Preference updates
- Randomized quote retrieval

6. Dashboard
- Stats panel
- Task/memo/daily-plan previews
- Repeat-cycle checks

7. Todo-kun (AI helper)
- A chat helper in the corner of the notebook (see "Todo-kun" below)
- Answers questions about tasks, plans, memos and stats; searches them
- Adds tasks, plans and memos after the person confirms on an Add card (with Undo)

## Scheduler Behavior

Scheduler runs every 5 minutes (`Asia/Manila`), in this order:
1. **Expire tasks**: pending tasks past their deadline become `failed` (`isExpired: true`, `failedAt`).
2. **Per-user daily reset**: when a user's cycle key changes, it is saved as `lastResetCycleKey` on the user and the daily stats run.
3. **Archive sync**: completed / failed live tasks older than the review window move into the Task Archive (`review-window-expired`).
4. **Archive cleanup**: archive entries whose `retentionDeleteAt` has passed are deleted.
5. **Guest cleanup**: expired guest notebooks and everything in them are deleted.

The reset state lives on the user document (`lastResetCycleKey`), so it survives server restarts. See Last Active Day Review below for how the archive feeds the repeat flow.

## Last Active Day Review (Repeat Tasks)

The **Review Last Active Day Tasks** modal is how yesterday's finished and missed tasks are handed back to the user. Nothing repeats on its own: the user decides, task by task, what comes back as a fresh task today. Everything not brought back stays in the **Task Archive** for a while (a reflective history), then deletes itself.

### Key Terms

| Term | Meaning |
| --- | --- |
| Cycle | One user day, from `resetHour` to the next `resetHour` (see ResetHour Alignment). Every cycle has a key (`computeRepeatCycleKey`). |
| Last active day | The most recent cycle that still has tasks waiting for review. Usually yesterday; after days away it is the last day the user actually had tasks. |
| Live tasks | `Task` documents: today's list. |
| Task Archive | `TaskArchive` documents: copies of finished or missed tasks, each with its own delete date. |
| Review | The archive entries of the last active day that are still waiting for a decision. |

### Lifecycle of a Task

1. **Today.** A task is created as `pending` with a deadline at the end of the current cycle.
2. **Missed.** When the deadline passes, the scheduler sets it to `failed` (`isExpired: true`, `failedAt`). Ticking it off before then makes it `completed`.
3. **Moved to the archive.** When the user next opens the dashboard after the reset, `GET /api/tasks/review` runs `syncPreviousCycleTasksToArchiveForUser`:
   - every `completed` / `failed` live task whose event time falls in the previous cycle is copied into `TaskArchive` with `archiveReason: "review-pending"` and `sourceCycleKey` = that cycle
   - the live copies are deleted, so today's list starts clean
   - per-user locking stops two requests from archiving the same tasks twice; the upsert key (`userId + originalTaskId + sourceCycleKey`) stops duplicates too
4. **Older leftovers.** The scheduler also archives finished tasks older than the review window with `archiveReason: "review-window-expired"`. These are kept as history but are **not** offered for review.
5. **Reviewed.** The user repeats some, all, or none (below).
6. **Deleted.** Each archive entry has a fixed `retentionDeleteAt`; the scheduler deletes entries once that date passes.

The "event time" used to place a task in a cycle is `completedAt` for completed tasks and `deadline` (then `failedAt`) for failed ones. A task finishing exactly at the reset moment still belongs to the cycle that just ended.

### When the Modal Opens

On dashboard load (`DashboardPage`, once per visit):

1. If the user snoozed the review and the snooze hasn't run out, stop.
2. Call `GET /api/tasks/review` (this also runs the archive move above).
3. Stop if `reviewRequired` is false (no tasks waiting).
4. Stop if this `cycleKey` was already handled in this browser.
5. Otherwise open the modal with the tasks, the summary (total / completed / failed), the retention days and the cycle key.

The review response (`getRepeatReviewForUser`):

- finds the newest `sourceCycleKey` among unrepeated archive entries with a reviewable reason (`review-pending`, `repeat-unselected`)
- returns that cycle's entries, one per original task, oldest event first, up to the review limit
- `reviewSource: "archive"`: the tasks listed are **archive entries**, not live tasks, so their `_id`s are archive entry ids

### What the Modal Shows

- Header: "Review Last Active Day Tasks" and a short explanation.
- A note with the retention rule: tasks not reused stay in the Task Archive for up to `retentionDays` (the user's `preference.dayTaskDelete`, default 30).
- The summary: Total, Completed, Failed.
- **Open Task Archive**: opens the full archive (it can return to this review).
- Filters: status tabs (All / Ongoing / Completed / Failed), category, colour. These only narrow the list on screen.
- The task list: tick tasks to pick them; click a task to view its details (closing the details returns here).
- "Remind me again later (3hrs)" tick.

### The Buttons

| Button | What happens | Marks the day handled? |
| --- | --- | --- |
| **Repeat Selected** (was Confirm Selected) | After a confirm step, each ticked archive entry is repeated: `POST /api/tasks/archive/:id/repeat` creates a fresh `pending` task (same title, description, category, colour) due at the end of the current cycle, and the entry gets `repeatedAt`, `repeatedIntoTaskId`. `stats.totalTasksCreated` goes up by one per task. | Yes |
| **Repeat All** | The same, for every task in the review. | Yes |
| **Delete All** | After a confirm step, deletes the listed tasks, then refreshes the review. | Yes |
| **Later** (was Dismiss) | Closes the modal. With "Remind me again later" ticked, the review is snoozed for 3 hours. | No: it asks again on the next dashboard load (or after the snooze) |

After repeating, the dashboard refetches tasks and the user, and the To-Do preview updates.

A repeated archive entry is never offered again (`repeatedAt` is set) and its `retentionDeleteAt` is moved to the new task's deadline, so the copy is cleaned up when that day ends.

### Retention

- Allowed retention values: 3, 7, 15 or 30 days (`preference.dayTaskDelete`); anything else falls back to 30.
- Retention is **fixed when the task is archived**. Changing the preference later only affects tasks archived after the change.
- The scheduler's archive cleanup deletes any entry whose `retentionDeleteAt` has passed. It never recalculates dates from the current preference.
- **Every entry expires.** The `TaskArchive` model gives any entry saved without a delete date the default 30 days (from `archivedAt`). Before each cleanup, the scheduler also back-fills entries that are missing one: a guest's entries end with the guest (`guestExpiresAt`), and anyone else's use their retention days. Entries whose owner no longer exists are deleted.
- **Guest demo history** (the 5 weeks behind the dashboard charts) is archived with `retentionDeleteAt` = the guest's expiry, so it is removed with the guest notebook after 24 hours.

### Where "Handled" and the Snooze Live

Both are stored in the browser's `localStorage`, not on the server:

| Key | Value |
| --- | --- |
| `todohi_task_review_handled_cycle_key` | The last cycle key the user acted on (a quick local check; the server's `review-done` state is the source of truth). |
| `todohi_task_review_modal_snoozed_until` | Timestamp until which the review is snoozed (3 hours from Dismiss with the reminder ticked). Expired values are cleared on the next check. |

### Related Pieces

- **To-Do preview "Last active day" filter and the Missed tab** read the same review data (`getYesterdayTasksPreview`), so last active day tasks can be shown under today's list without being live tasks.
- **Task Archive modal** lists every archive entry with its days left, and can repeat or delete single entries (`POST /api/tasks/archive/:id/repeat`, `DELETE /api/tasks/archive/:id`).
- **Legacy live repeat** (`POST /api/tasks/repeat` with `repeatTaskIds`) repeats live tasks and marks the archive entries of tasks not picked as `repeat-unselected`. The current review uses the archive path.

### Main Files

| Area | Files |
| --- | --- |
| Review data | `backend/src/utils/repeatReview.js`, `backend/src/controllers/taskController.js` (`getRepeatReview`) |
| Moving tasks into the archive | `backend/src/utils/taskArchiveSync.js`, `backend/src/utils/taskArchive.js` |
| Repeat / delete an archive entry | `backend/src/utils/taskArchiveActions.js`, `backend/src/utils/repeatTasks.js` |
| Cycle maths | `backend/src/utils/resetCycle.js` (`getCycleWindow`, `computeRepeatCycleKey`, `computeRepeatDeadline`) |
| Scheduler jobs | `backend/src/utils/scheduler.js`, `backend/src/utils/taskArchiveCleanup.js` |
| Opening the modal | `frontend/src/pages/DashboardPage.tsx` (`checkRepeatReview`) |
| Modals | `frontend/src/components/common/modals/RepeatTaskModal.tsx`, `RepeatConfirmModal.tsx`, `DeleteConfirmModal.tsx`, `TaskArchiveModal.tsx` |
| Frontend helpers | `frontend/src/utils/repeatReview.ts` (snooze, handled cycle, last active day previews) |
| Planning notes | `context/repeat-task-rework-phases.md`, `context/frontend-repeat-task-rework-phases.md` |

### Decided Reviews ("review-done")

Once the user acts on a review with **Repeat Selected** or **Repeat All**, the frontend calls `POST /api/tasks/review/complete` with the review's entry ids. Every entry that was not repeated changes from `review-pending` to `review-done`:

- it stays in the Task Archive until its `retentionDeleteAt`, like any archived task
- it is never offered for review again, on any device: `reviewRequired` is true only while the last active day still has a `review-pending` entry
- it still appears in the last active day list (`GET /api/tasks/review` returns `review-pending`, `review-done` and legacy `repeat-unselected` entries), so the To-Do card's "Last active day" list and Missed tab keep showing yesterday's tasks
- the Task Archive's **Review Last Active Day** button opens the review whenever it has tasks, decided or not, so a task can still be brought back later

**Delete All** removes the archive entries themselves (`DELETE /api/tasks/archive/:id`), so nothing is left to ask about. **Later** (dismiss) decides nothing: the review is offered again on the next dashboard load, or after the 3-hour snooze. The browser's handled flag (`todohi_task_review_handled_cycle_key`) is still written, but only as a quick local check; the server is the source of truth.

### Fixed Issues (December 2026)

- Delete All deleted nothing: it sent archive entry ids to the live task delete. It now deletes archive entries (`DeleteConfirmModal` with `fromArchive`).
- The "Ongoing" tab was always empty: removed (the review shows All / Done / Missed).
- "Handled" was per browser, and unpicked tasks stayed reviewable: replaced by the server-side `review-done` state above.
- Old styling: both modals now use the spiral notebook page, stitched buttons, the shared Filter modal, and a page turn between them.

## Linked Tasks, Memos and Plans

The To-Do list, the Memo Board and the Daily Planner share items instead of keeping separate copies (`backend/src/utils/itemLinks.js`).

### Task and memo

- "Add Memo from this Task?" makes a memo that remembers its task (`memo.taskSourceId`, `task.memoId`).
- The task's **description** and the memo's **note** are the same text: editing either one updates the other.
- Tasks can still be made on their own (low-priority, unscheduled to-dos).

### Plan and task (fully linked)

Every Daily Planner plan has its own To-Do task (`plan.linkedTaskId`, `task.linkedPlanDate` + `task.linkedPlanId`).

- **When the task appears:** a plan for today gets its task right away. A plan for a later day gets its task on that day (`ensureTodayPlanTasks` runs whenever tasks are fetched).
- **Ticking:** ticking the plan ticks the task, and ticking the task ticks the plan. A missed task stays missed.
- **Editing:** title, description, category and colour follow both ways (and a task's description still flows on to its memo).
- **Deleting:** deleting either one deletes the other. A new plan that fully covers an old one removes the old plan and its task; partly covered plans are trimmed and keep their task.
- **Copying a day:** the copies are fresh plans (new ids, unticked), each with its own task; the target day's old plans and their tasks are replaced.
- **Done is manual:** time passing never ticks a plan off (`plan.isDone`, `PATCH /api/daily-plans/done/:date/:planId`). Past, unticked plans show their time in red.

### Day Routines

A whole day's schedule saved under a name ("Weekday routine"), so a day can be filled in one go instead of adding presets plan by plan (`DayRoutine` model, Daily Planner → left column → Day Routines tab).

- **Save:** the day shown in the planner, with a name. Saving the same name again updates that routine.
- **Use:** on an empty day it is applied straight away. On a day with plans it asks: **Add around them** (overlapping times are trimmed or replaced, like adding a plan by hand) or **Replace the day** (the day's plans and their tasks are cleared first).
- Every plan a routine adds gets its To-Do task (today's right away, a later day's on that day).
- Guests start with a "Weekday routine" and a "Weekend routine".

### Day done and the streak

- **Mark Day Done** (Daily Planner, today only) sets the day's plan status to completed; pressing it again undoes it.
- Plans can be ticked off or undone **today and yesterday** (a grace day, e.g. for a plan you forgot to tick before bed); older days are a record and stay locked.
- A day counts toward the streak once **at least 80% of its plans are ticked off** (a grace: it needn't be all of them), or when it is switched to Day: Done (everything done). A day with no plans never counts.
- The streak is worked out from the plan history (`backend/src/utils/planStreaks.js`): consecutive counted days ending today (if counted) or yesterday, and the longest run ever. It is recalculated whenever a plan is ticked, added or deleted, on Day: Done, and at each reset, so it always matches the dashboard heatmap and can't double count.

### Frontend refresh

Changes on one side can change another, so the contexts listen for window events (`frontend/src/utils/linkEvents.ts`): a task change reloads memos and the planner; a memo change or a plan change reloads tasks.

### Routes

- `PATCH /api/daily-plans/done/:date/:planId` (`{ isDone }`)
- `POST /api/daily-plans/complete` (`{ date }`: toggle the day done; returns the streak)
- `GET /api/daily-plans/routines`, `POST /api/daily-plans/routines` (`{ name, date }`), `DELETE /api/daily-plans/routines/:id`, `POST /api/daily-plans/routines/:id/apply` (`{ date, mode: "add" | "replace" }`)

## Refactoring and Utility Architecture

Refactoring is a core project need, not optional cleanup. ToDoHi now spans interconnected productivity systems (tasks, planner, stats, reset cycles, memos), and consistency is critical.

### Why Refactoring Matters Here
- Prevent resetHour logic drift across frontend and backend
- Keep planner/task/deadline behavior consistent as features grow
- Reduce duplicated business logic in controllers/components
- Make advanced planner features possible without regressions
- Improve onboarding speed and implementation confidence

### Current Utility-Driven Strengths

Backend utility patterns already in use:
- `backend/src/utils/helpers.js`
- `backend/src/utils/scheduler.js`
- `backend/src/utils/dailyStats.js`
- `backend/src/utils/memoBoard/*`

Frontend utility patterns already in use:
- `frontend/src/utils/resetCycle.ts`
- `frontend/src/utils/computeDeadline.ts`
- `frontend/src/utils/statsUtils.ts`
- `frontend/src/utils/taskUtils.ts`
- `frontend/src/utils/memoUtils/*`
- `frontend/src/utils/quoteUtils.ts`

These are good foundations and should be expanded deliberately.

### Refactoring Direction

1. Consolidate domain rules
- Centralize reset window/cycle logic to avoid mismatch between server and client behavior.

2. Keep helpers pure where possible
- Move calculation/transformation logic into pure utils.
- Keep controllers/components focused on orchestration.

3. Introduce service boundaries in backend
- Shift large controller logic into feature services (task service, planner service, stats service).

4. Strengthen shared contracts
- Align API payload shapes and date/time semantics across frontend/backend.

5. Build testable modules first
- Prioritize unit tests around resetHour windows, planner overlaps, deadline transitions, and scheduler cycle logic.

## DailyPlanner MVP Scope (Recommended)

- Dedicated planner page
- Add/edit/delete planner sessions
- Time-range support
- Optional linked task reference
- Timeline rendering
- ResetHour-aware day boundaries

Keep first release focused. Advanced intelligence can follow.

## Future DailyPlanner Extensions (Post-MVP)

- Overbook detection
- Focus balance suggestions
- Session analytics
- Productivity pattern insights
- Smart recommendations
- Burnout/rhythm warnings

These are intentional future directions, not immediate requirements.

## Todo-kun (AI helper)

Todo-kun is the notebook's chat helper. Plans and decisions: `context/ai-assistant-plan.md`
(and its "Known limitation" section), progress: `context/ai-assistant-phases.md`, the cost
and safety rules: `context/AI_CONTEXT.md`.

**How it answers (rules first, AI second)**
- A free **rules engine** (`backend/src/assistant/engines/rules/`) answers most messages
  with no AI call: today's tasks and plans, one task's status, search, showing a memo,
  streak and stats, app help, and adding tasks, plans and memos from plain phrasings.
- Only what the rules can't handle goes to **Claude Haiku** (`engines/claude/`), with the
  same tools. **Haiku only, never a bigger model** (checked in `client.js`), no automatic
  retries, short replies, at most 3 tool calls per message.
- Nothing is saved by the AI: write tools only *prepare* an item; the person confirms it
  on the **Add card** (title, category, colour, plan times, description), and
  `POST /api/assistant/confirm` saves it. Each added item has **Undo**.
- Plan clashes show a card with choices (make room, fit in the free part, move, choose
  which plans to take time from, pick another time) and a picture of each choice.

**Limits (per day, reset at midnight)**
- Guests: 5 quick questions (rules) and 3 AI answers; signed-in: 15 and 10.
  Guests are also counted per network (an HMAC of the IP; the IP itself is never stored).
- App-wide: 100 messages a day and 300,000 AI tokens a month.
- Only counts are stored, never message text.

**Backend environment**
| Name | Value |
|---|---|
| `ASSISTANT_ENABLED` | `true` to turn Todo-kun on |
| `ASSISTANT_ENGINE` | `hybrid` (rules, then Claude) or `rules` (no AI at all) |
| `ANTHROPIC_API_KEY` | backend only, never in the frontend or the repo (prepaid credits, auto-reload off) |
| `ASSISTANT_GLOBAL_DAILY_LIMIT` | `100` |
| `ASSISTANT_MONTHLY_TOKEN_CAP` | `300000` |
| `ASSISTANT_OWNER_EMAILS` | optional: who may read `GET /api/assistant/budget` |
| `ASSISTANT_IP_SALT` | optional: a long random string for the network counter |

For local testing only, `ASSISTANT_GUEST_FREE_LIMIT`, `ASSISTANT_GUEST_DAILY_LIMIT` and
`ASSISTANT_GUEST_DAILY_TOKENS` raise the guest limits. Leave them out on the live server.

**Routes**
- `GET /api/assistant/status` (on/off and what's left today)
- `POST /api/assistant` (a message), `POST /api/assistant/confirm` (save an Add card)
- `POST /api/assistant/undo-plan` (undo a plan that trimmed others)
- `GET /api/assistant/budget` (owner only)

## API Surface (High-Level)

Auth:
- `POST /api/auth/register`
- `POST /api/auth/login`
- `GET /api/auth/me`

User:
- `PATCH /api/user/preference`
- `PATCH /api/user/upload-profile`

Tasks:
- `POST /api/tasks/`
- `GET /api/tasks/`
- `PUT /api/tasks/reorder`
- `PATCH /api/tasks/:id/complete`
- `PUT /api/tasks/:id`
- `POST /api/tasks/repeat`
- `DELETE /api/tasks/:id`
- `GET /api/tasks/review` (last active day review; also moves the previous cycle into the archive)
- `POST /api/tasks/review/complete` (`{ archiveEntryIds }`: the entries not repeated become `review-done`)
- `GET /api/tasks/archive`
- `POST /api/tasks/archive/:id/repeat`
- `DELETE /api/tasks/archive/:id`

Preset Tasks:
- `GET /api/task-presets/`
- `POST /api/task-presets/` (upsert by title)
- `DELETE /api/task-presets/:id`

Daily Plans:
- `POST /api/daily-plans/create`
- `GET /api/daily-plans/:date`
- `PUT /api/daily-plans/edit/:date/:planId`
- `PUT /api/daily-plans/time/:date/:planId`
- `DELETE /api/daily-plans/:date/:planId`
- `POST /api/daily-plans/copy`
- `POST /api/daily-plans/complete`
- `PATCH /api/daily-plans/done/:date/:planId` (tick a plan off)
- `GET|POST /api/daily-plans/routines`, `DELETE /api/daily-plans/routines/:id`, `POST /api/daily-plans/routines/:id/apply` (Day Routines)
- `GET /api/daily-plans/presets` (Plan Presets, one per title)
- `POST /api/daily-plans/presets` (upsert by title)
- `PATCH /api/daily-plans/presets/:id` (pin)
- `DELETE /api/daily-plans/presets/:id`

Memo Board:
- `POST /api/memoboard/`
- `POST /api/memoboard/from-task`
- `GET /api/memoboard/`
- `PUT /api/memoboard/:id`
- `PATCH /api/memoboard/layout`
- `DELETE /api/memoboard/:id`

Quotes:
- `GET /api/quotes/categories`
- `GET /api/quotes/category/:category`
- `PUT /api/quotes/preferences`
- `GET /api/quotes/random`

Stats:
- `GET /api/stats/`
- `GET /api/stats/history` (raw tasks, memos and plans for the dashboard charts and the planner calendar)

## Local Setup

Prerequisites:
- Node.js 18+
- npm
- MongoDB URI (local or Atlas)

Install:
```bash
cd backend && npm install
cd ../frontend && npm install
```

Backend env (`backend/.env`):
```env
MONGO_URI=<mongodb-uri>
JWT_SECRET=<secret>
PORT=3500
```

Run locally:
```bash
cd backend
npm run server

cd ../frontend
npm run dev
```

## Docker

Run both services with Docker Compose:
```bash
docker compose up --build
```

Current compose setup reads backend variables from `backend/.env`.

## Naming Note

Product language uses `DailyPlanner`; current API/model naming in code uses `daily-plans` / `DailyPlan`. Keep this mapping explicit during refactors to avoid confusion.

## Elevator Pitch

ToDoHi is a psychologically aware execution-layer productivity system that helps users structure, plan, and complete their day through task flow, time planning, and reset-cycle-aware momentum design.
