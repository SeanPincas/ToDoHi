# AI Assistant: implementation context

Status: **decided, not built yet.** Console set up 2026-12-14: $5 prepaid,
auto-reload off, $5 monthly spend limit, email alerts at $1 / $3, key
`todohi-portfolio` (expires 2027-12-14) in `backend/.env`,
`ASSISTANT_ENABLED=false`. This file is the brief a session builds
from. Read it fully before touching code; update the "Progress" list at the
bottom as phases land.

## What it is

A chat assistant inside ToDoHi that **acts on the user's notebook**. It is
not a general chatbot: every reply is grounded in the user's own tasks,
plans, memos and stats, and anything it changes shows up on the dashboard.

Examples it must handle in v1:

- "Add *buy rice* for tomorrow at 9" → a To-Do task
- "Plan gym 5–6 pm today" → a Daily Plan block (same overlap rules as Add Plan)
- "Make a memo of these notes: …" → a memo
- "What's left on my plan today?" / "What did I miss yesterday?" → reads
- "How's my streak?" / "How did this week go?" → reads stats

## Decisions (made with the user, 2026-12-14)

| Topic | Decision |
|---|---|
| Provider | **Anthropic Claude API**, through the official Node SDK `@anthropic-ai/sdk`. Model: **`claude-haiku-5-5`**. **Haiku only, never higher** (absolute rule; `client.js` refuses any non-Haiku name, see `AI_CONTEXT.md`). |
| Voice | **None in v1.** Text only. (Later option: browser speech, Chrome/Edge/Safari.) |
| Guests | **Allowed, with a small daily limit** (see Limits). |
| Scope v1 | **Read + add + app help.** Reads tasks, plans, memos and stats; adds tasks, plans and memos (each with Undo); explains how ToDoHi features work from the guide text (`guides.tsx`). No edit, tick, move or delete tools in v1. |
| Limits | **Two daily allowances** (2026-12-15): **quick questions** answered free by the rules engine (guests **5**, signed-in **15**) and **AI answers** from Claude (guests **3**, signed-in **10**). Asking "AM or PM?" uses neither. Guests are counted **per account AND per network** (hashed IP) for both. Messages ≤ **300 characters** (counter `0 / 300`). |
| Look | **A1 spiral notebook page** (design canvas "ToDoHi assistant chat", 2026-12-14). Desktop: a panel above a round button in the bottom-right corner. Phones and tablets (≤1023px): a centred modal over a dimmed screen. |
| Button | On **every signed-in page** (not login or landing). |
| Name & mascot | **Todo-kun** (owner, 2026-12-15): the AI helper's name and mascot, a simple line-drawn face of a boy with round glasses (`components/assistant/TodoKun.tsx`, inline SVG, original drawing). On the round button, in the title (with a small "AI" tag) and in the greeting. Tooltip "Todo-kun · AI helper"; Claude is told it is Todo-kun, an AI helper. **Expressions** follow the chat (title + button): *thinking* while waiting (eyes up, thought dots), *talking* while a reply appears (mouth moves, ~1-4 s by length), *happy* otherwise, *sad* on an error or limit (until the next message) and **after a reply that apologises or brings bad news** ("sorry", "unfortunately", "I'm afraid", "I can't / couldn't", "unable to"): he stays sad until the next reply, then happy again unless that one is sad too. No circle badge. **Intro**: until the first message the header shows only ✕ and the greeting shows the big face; on the first send the greeting text fades (0.2 s), then the face glides and shrinks into the header (FLIP, 0.48 s) and "Todo-kun · AI · ?" fades in. Reduced motion: no glide. |
| History | **Kept until page refresh**: lives in app-level state, survives moving between pages, gone on reload or logout. Nothing stored on the server. |
| Engine | **Hybrid, swappable.** A free rule-based engine answers the common commands (no API call, no cost); Claude handles only what the rules don't catch. Chosen by `ASSISTANT_ENGINE` = `rules` / `hybrid` / `claude`. See "Engines". |
| Budget | **Portfolio demo only, minimal spend.** Prepaid pay-as-you-go credits (no subscription, no auto-reload), hard caps in the app AND in the Anthropic console. See "Budget guard". |

## Architecture (non-negotiable)

- The API key lives **only on the backend**: `ANTHROPIC_API_KEY` in
  `backend/.env` locally and in Render's Environment. Never in the frontend,
  never in git (`.env` is already ignored; add the key name to
  `.env.example` with no value).
- Frontend → `POST /api/assistant` (auth required) → the chosen **engine** → back.
  The frontend never knows which engine answered.
- Every engine acts only through the shared **tools**; the tools call the
  **existing controllers**, so validation, overlap rules, streak maths and
  link-ups stay in one place.
- The client never sends the whole history: the backend fetches what a tool
  needs, per request.

### Engines (swappable, easy to remove)

One interface, every engine implements it:

```js
// engine.reply({ message, history, ctx }) -> { reply, actions, usage? }
//   ctx: { user, todayKey, timeZone, tools }   (tools = the shared handlers)
//   usage: { input, output } tokens (only engines that call an API)
```

| `ASSISTANT_ENGINE` | What answers | Cost |
|---|---|---|
| `rules` | the rule-based engine only; unknown phrasing → a friendly "try one of these" reply with examples | free |
| `hybrid` (default) | rules first; if no rule matches, Claude | Claude only for the leftovers |
| `claude` | Claude for everything | every message |

- **Rules engine** (`engines/rules/`): a list of intents, each a set of
  phrase patterns + a small parser for dates and times ("tomorrow", "friday",
  "at 9", "9am", "5–6 pm", "in 2 hours") resolved with the user's reset hour
  and time zone. A match calls the same tools Claude would.
- **Claude engine** (`engines/claude/`): the SDK client, system prompt, tool
  schemas built from the shared tools, the tool loop and the budget guard.
- **Removing AI entirely**: set `ASSISTANT_ENGINE=rules`, or delete
  `engines/claude/` and its one line in `engines/index.js`. Nothing else
  imports it.
- **Swapping the provider** (another AI later): add `engines/<name>/`
  implementing `reply()`, register it in `engines/index.js`, point
  `ASSISTANT_ENGINE` at it. Tools, routes and frontend stay untouched.
- **Removing the whole feature**: delete `backend/src/assistant/`, the route
  + its `server.js` line, `frontend/src/components/assistant/`,
  `frontend/src/api/assistantApi.ts`, and the two entry buttons.

### Backend files to add

```
backend/src/routes/assistantRoute.js         POST /api/assistant (+ GET /status)
backend/src/controllers/assistantController.js   limits, picks the engine, responds
backend/src/assistant/tools.js               shared tool handlers (read + add)
backend/src/assistant/callController.js      runs an Express handler in-process
backend/src/assistant/budget.js              per-user, app-wide and monthly caps
backend/src/assistant/engines/index.js       picks the engine from ASSISTANT_ENGINE
backend/src/assistant/engines/rules/index.js     the rules engine (reply)
backend/src/assistant/engines/rules/intents.js   phrase patterns per intent
backend/src/assistant/engines/rules/when.js      date / time phrase parser
backend/src/assistant/engines/claude/index.js    the Claude engine (reply + tool loop)
backend/src/assistant/engines/claude/client.js   SDK client + MODEL constant
backend/src/assistant/engines/claude/prompt.js   the system prompt
backend/src/models/assistantUsageModel.js    per-user daily counter
backend/src/models/assistantBudgetModel.js   month tokens / app-wide day count
```

Budget caps (daily, monthly tokens) apply to engines that call an API;
rules-engine replies are free and only count toward the per-user and
per-minute limits.

Mount in `server.js` next to the others:
`app.use("/api/assistant", assistantRoutes);`

### Reusing controllers: `callController`

The controllers are Express handlers (`(req, res) => …`). Rather than
rewriting them as services, run them with a fake `req`/`res`:

```js
// callController(handler, { user, body, params, query }) -> { status, data }
// builds req = { user, body, params, query }, res = { status(), json() }
// and resolves with whatever the handler sent.
```

So `create_task` calls `taskController.createTask` with `req.user` set to the
signed-in user: same validation, same defaults, same errors. If a controller
later needs more of `req`, add it to the adapter, not to the tools.

### Tools (v1: read + add)

| Tool | Calls | Notes |
|---|---|---|
| `list_tasks` | `taskController.getTasks` | optional filter: pending / completed / failed |
| `get_last_active_day` | `taskController.getRepeatReview` | what was missed / done |
| `get_day_plan` | `dailyPlanController.getDailyPlan` | `date` YYYY-MM-DD |
| `list_memos` | `memoController.getAllMemos` | titles + categories only, trimmed |
| `get_stats` | `statsController.getStatsHistory` + user stats | streak, longest, this week vs last |
| `create_task` | `taskController.createTask` | title, category, optional deadline, colour |
| `add_plan` | `dailyPlanController.createDailyPlanEntry` (uses `addPlanToDay`) | date, start, end, title, category; **overlaps return the conflict** instead of replacing; v1 never overwrites |
| `create_memo` | `memoController.createMemo` | note or list memo; title, content or list rows, category |

Rules for every tool:
- Inputs validated with the same enums the app uses (categories from
  `utils/helpers.js` `validCategories`; dates YYYY-MM-DD; times HH:mm).
- Results returned to Claude are **trimmed** (ids, titles, times, status),
  never whole documents.
- Today/tomorrow are resolved on the **server** from the user's reset hour
  and time zone (send the browser's IANA time zone with each request), the
  same way `utils/resetCycle.js` decides "today".

### The request loop (`assistantController`)

1. Check auth, the daily limit, and message length.
2. Build `messages`: the last 4 turns the client sent (cap ~1,500 chars
   in total) + the new message. No server-side chat history in v1.
3. Call Claude with `system`, `tools`, `messages`, `max_tokens` 800,
   `output_config: { effort: "low" }`.
4. While the reply asks for tools: run them (max 3 tool calls per message),
   send the results back, continue.
5. Respond with `{ reply, actions: [...] }`, where each action is a receipt:
   `{ type: "task" | "plan" | "memo", id, label, when, undo: { method, path } }`.
6. Count the message in `AssistantUsage`.

Streaming can come later (phase 3b); v1 can return the whole reply at once,
with a "thinking…" state in the UI.

### Budget guard (portfolio demo: minimal spend)

This is a demo feature on a portfolio site, not a product. It runs on a
small **prepaid** balance and must stop on its own long before that runs
out. Layers, from the outside in:

1. **Anthropic console (the real ceiling)**
   - Buy a small amount of **prepaid credits** (pay-as-you-go). No
     subscription, no plan upgrade, **auto-reload OFF**.
   - Set a low **monthly spend limit** on the workspace / key.
   - When the credits run out, calls fail; the app shows "The assistant is
     resting for now" (no crash, no retries).
2. **App kill switch**: `ASSISTANT_ENABLED=true|false` env on Render.
   `false` → 503 and the buttons hide. Flip it off any time, no deploy.
3. **App-wide daily cap**: `ASSISTANT_GLOBAL_DAILY_LIMIT` (default **100**
   messages/day across everyone). Stops a viral visit from draining credits.
4. **App-wide monthly token cap**: `ASSISTANT_MONTHLY_TOKEN_CAP` (default
   **300,000** input + output tokens). Each reply's `usage` (input/output
   tokens from the API response) is added to an `AssistantBudget`
   `{ monthKey, tokens, messages }` record; at the cap the assistant is off
   until next month.
5. **Per-user daily caps**: AI answers guests **3**/day, signed-in **10**/day;
   free quick questions guests **5**, signed-in **15** (separate counters).
   AI answers also have a **daily token allowance** per person (guests
   **15,000**, signed-in **50,000**, sized for 3 / 10 answers; whichever runs out first stops AI
   answers), since one heavy answer can cost several light ones. Guests
   are also counted per network: `AssistantUsage` keeps a row keyed by a
   SHA-256 hash of the IP (+ a server secret salt, never the raw IP) for the
   day, shared by every guest account from that connection. Rows are
   deleted after the day ends (TTL index on a `expiresAt` date).
6. **Per-minute cap**: `express-rate-limit`, 5 requests / minute / user.

Keeping each message cheap:

- **Smallest model**: `claude-haiku-5-5`. Haiku only, never higher (absolute rule).
- **Thinking off** (`thinking: { type: "disabled" }`, Haiku 5.5 guide): fewer output
  tokens and faster replies.
- **Short replies**: the prompt asks for 1–3 sentences. `max_tokens` 800,
  because Haiku 5.5 thinks adaptively and its thinking counts toward
  `max_tokens` (at 300 the thinking used it all and no answer came back).
  `output_config.effort: "low"` keeps thinking to a minimum; the docs
  give no way to switch it off.
- **Short prompt**: system prompt under ~250 words; tool descriptions one
  line each; only the 8 v1 tools are sent.
- **Prompt caching** on the system prompt + tool list (they are identical
  on every call), if the API offers it for the model, so repeats cost less.
- **Small history**: last 4 turns, ~1,500 characters.
- **Small inputs**: message ≤ 300 characters (counter in the input).
- **Trimmed tool results**: ids, titles, times, counts only; lists capped
  (e.g. 20 tasks, 15 memos, one day of plans).
- **Few round trips**: max 3 tool calls per message.
- **No retries** on provider errors (fail fast, tell the user).
- **Answer without the AI when possible** (later idea): canned replies for
  "hi" / "help", which show the guide instead of calling the API.

Monitoring: log per message `[Assistant] ok in=<tokens> out=<tokens>` (counts
only, never text), and a small owner-only `GET /api/assistant/budget`
(month's tokens/messages, today's count) to keep an eye on spend.

### Limits, cost, safety

- **Daily messages:** signed-in users 10/day, guests 3/day
  (`AssistantUsage { key, dayKey, count, expiresAt }`, where `key` is
  `user:<id>` or, for guests, also `net:<hash of IP>`; a guest is blocked
  when either reaches 3), plus the app-wide caps above.
  Over a limit → 429 with a friendly message the UI shows as an error toast.
- Also an Express `rateLimit` on the route (5 requests / minute).
- Message ≤ 300 characters; history capped as above; `max_tokens` 800, effort low.
- If `ANTHROPIC_API_KEY` is missing, the route answers 503 "Assistant isn't
  set up", and the UI hides the button.
- **Logs:** errors and counts only (`[Assistant] …`), **never message
  content**.
- Privacy Policy (`LegalDocumentModal`): add that assistant messages, and the
  notebook data the assistant reads to answer, are sent to Anthropic.

### System prompt (outline)

- You are ToDoHi's notebook assistant. Be brief, warm, plain words.
- Only act through the tools; never invent tasks, plans or numbers.
- v1 can read and add; for edit / tick / delete, say it can't yet and point
  to the button in the app.
- Ask one short question when a request is missing something essential
  (e.g. no time for a plan); otherwise pick sensible defaults
  (category "others", today).
- After adding, confirm in one line; the app shows the receipt.

## Known limitation: rules-first, not AI-first (decided 2026-12-15)

Todo-kun is **rules-first**. The free rules engine (`engines/rules/`) answers most
messages with fixed patterns: adding tasks, plans and memos, the "Add to:" card,
clash cards, "option 2" picks, the memo description question. Only what the rules
can't handle goes to Claude Haiku (hybrid engine).

What this means:
- Behaviour is mostly hand-written if-then rules, so it can feel scripted ("no brain").
  Each new case (a follow-up wording, a new card) needs a new rule or a prompt line.
- Unusual wording can be caught by a rule and answered wrongly instead of reaching the AI.
- The pop-up cards are built by the server, not chosen by the AI.

Why we keep it (owner's choice): cost. Rules answers are free; every AI answer costs
tokens from the small prepaid balance (300k tokens/month app-wide, Haiku only).
An AI-first design (every message to Haiku, an `ask_user` tool so Claude builds the
cards itself) was considered and **not chosen**. Keep extending the rules engine,
and send to Claude only what the rules can't handle.

## Frontend

### Files to add

```
frontend/src/api/assistantApi.ts                 sendMessage({ message, history, timeZone })
frontend/src/components/assistant/AssistantModal.tsx
frontend/src/components/assistant/AssistantModal.css
frontend/src/components/assistant/AssistantReceipt.tsx
frontend/src/components/assistant/AssistantUsageRing.tsx   ring in the typing bar + usage details card
```

- Opened from a **round floating button** in the bottom-right corner on every
  signed-in page (rendered once in `Layout`). On phones/tablets it sits above
  the bottom tab bar (`bottom: var(--bottom-nav-room) + 12px`) so it never
  covers it.
- Lazy-loaded like the other signed-in modals (`SignedInModals.tsx`).
- Chat history lives in app-level state (a provider above the routes), so it
  survives moving between pages and is cleared on reload or logout. Not
  stored on the server or in browser storage.
- After an action, announce the matching link event so the dashboard
  refreshes: `TASKS_CHANGED`, `PLANS_CHANGED`, `MEMOS_CHANGED`
  (`utils/linkEvents.ts`), and show a success toast (`useToast`).
- **Undo** on each receipt calls the existing delete route for that item
  (task / plan / memo), then announces the link event again.

### Look (design system)

- Chosen design: **A1 spiral notebook page**. Desktop: a ~380×620 panel above
  the round button, bottom-right, dashboard still visible. ≤1023px: a
  centred modal (~86% of the screen height) over a dimmed backdrop.
- A spiral notebook page like Review Last Active Day / Task Archive
  (`.spiral-page`, `TaskReviewPages.css` patterns): punched holes, red margin
  line, ruled lines; title "Notebook helper" with a "?"
  `GuideButton` (add an `assistant` entry to `components/common/guide/guides.tsx`).
- **Usage ring** (owner, 2026-12-15), like Claude's context ring: a small
  circle **in the typing bar, just before the send (paper plane) button**.
  **One typing box** (owner, 2026-12-15): the message field, the
  character counter ("0/300"), the ring and the send button all sit inside
  the same rounded, bordered box (field borderless inside it).
  It fills as today's AI tokens are used (`remaining.aiTokens`).
  - It is a real `<button>` (`aria-label` "AI usage today: 42% used").
    **Hover** (desktop) or **click / tap** (all screens) opens a small
    **usage details** card above it:
    - AI today: ring + "42% used" (tokens, as a percentage)
    - AI answers left: small "33% used" + **2 of 3** (`remaining.ai`)
    - Quick questions left: small "20% used" + **4 of 5** (`remaining.free`)
    - each row's small % is how much of that allowance is used today; the
      big % at the top is today's AI tokens (quick questions use none)
    - "Resets at midnight." and, for guests, "Sign up for more."
  - The card closes on Esc, a click outside, or the ring again; it is
    keyboard reachable (Tab to the ring, Enter / Space opens it).
  - Ring colours: green under 70%, amber 70–89%, red 90%+; full = "AI
    answers are done for today. Quick questions still work."
  - Updated from `/status` when the chat opens and from every reply.
  When it's full: "AI answers are done for today. Quick questions still
  work."
- User messages: blue-ink notes on the right (pale blue, bold). Assistant
  replies: plain pencil text on the left. Greeting with dashed suggestion
  chips. "Thinking…" in grey italics with three dots. Limit/error notes:
  red-bordered slip, slightly tilted.
- Receipts as small paper strips ("✓ Added *Buy rice* · tomorrow 9:00 · Undo").
- Input: design-system `.field-*`; send button `.btn` (icon on phones).
- Phones/tablets: the centred modal, icon-only send and close buttons
  (`aria-label`s), using the overlay grid column fix from the review pages;
  sizes follow `ui-responsive-layout-rules.md`.

## Phases

Step-by-step version, with sub-steps and "done when" checks:
`context/ai-assistant-phases.md`.


1. **Mockups**: 3–5 chat card options on a design canvas (notebook style).
2. **Backend read-only**: route, Claude client, `callController`, the five
   read tools, limits, usage counter, missing-key 503. Test with curl.
3. **Frontend chat**: modal, API client, thinking state, errors, history.
4. **Add tools**: `create_task`, `add_plan`, `create_memo`, receipts, Undo,
   link events, toasts.
5. **Polish**: guide entry, Privacy Policy text, README section, phone /
   tablet / 1024px layout checks.
6. *(after v1)* Streaming replies; edit / tick tools with confirm cards for
   destructive ones; optional browser voice input.

## Setup the user must do

1. Create an Anthropic API key (console.anthropic.com). Add a **small
   prepaid credit** balance (pay-as-you-go), keep **auto-reload off**, and
   set a **low monthly spend limit**. No subscription is needed.
2. Put it in `backend/.env` as `ANTHROPIC_API_KEY=...` (never paste it in chat),
   plus `ASSISTANT_ENABLED=true`.
3. Add the same variables in Render → Environment, then redeploy.
4. To pause it at any time: set `ASSISTANT_ENABLED=false` on Render.

## Progress

- [x] 0.1 Console: $5 prepaid, auto-reload off, $5 limit, key in backend/.env
- [x] 0.2 Env names in .env.example and DEPLOY.md; SDK installed
- [x] 1. Mockups (A1 spiral notebook page chosen, 2026-12-14)
- [x] 2. Backend read-only (2.1 adapter ✓, 2.2 read tools ✓, 2.3 rules engine + AM/PM clarify ✓, 2.4 limits ✓, 2.5 route ✓, 2.6 Claude engine ✓)
- [x] 3. Frontend chat
- [x] 4. Add tools (2026-12-15)
- [ ] 5. Polish
