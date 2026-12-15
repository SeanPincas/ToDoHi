# Operation: AI Assistant - Implementation Phases

This document breaks the AI Assistant into small, safe slices. Each sub-phase
ends with something that can be tested on its own, so a session can stop
after any of them and the app still works.

Operation context source:
- `context/ai-assistant-plan.md` (decisions, architecture, tools, limits)

Decisions (2026-12-14):
- engine: hybrid, swappable (`ASSISTANT_ENGINE` = rules / hybrid / claude):
  free rules for the common commands, Claude only for the rest
- provider: Anthropic Claude API, model `claude-haiku-5-5`: **Haiku only, never higher** (absolute rule)
- voice: none in v1
- guests: allowed, small daily limit
- v1 scope: read + add (no edit / tick / move / delete tools)
- budget: portfolio demo, minimal spend: prepaid credits, auto-reload off,
  hard caps in the console and in the app (see "Budget guard" in the plan)

Do not change:
- existing routes, controllers' behaviour, or their responses
- task / plan / memo / stats logic (the assistant calls it, never copies it)
- the dashboard, memo board and modals (only add an entry point)
- `.env` handling: the key is never committed, logged or sent to the frontend

Working rules:
- one sub-phase per commit; commit message names the phase ("AI 2.3: …")
- the user commits and pushes from Windows (never from the device shell)
- run tsc / `node --check` after every sub-phase; build check before a push
- tick the Progress list in `ai-assistant-plan.md` as phases land

---

## Phase 0 - Prep

Purpose:
- get the account, key and local setup ready so later phases only write code

### Phase 0.1 - API key and billing (user) - DONE 2026-12-14
($5 prepaid, auto-reload off, $5 monthly limit, alerts at $1 / $3,
key `todohi-portfolio` expiring 2027-12-14, in `backend/.env`,
`ASSISTANT_ENABLED=false`)

Steps:
1. Create an API key at console.anthropic.com.
2. Buy a **small prepaid credit** balance (pay-as-you-go). Keep
   **auto-reload OFF**. No subscription or plan upgrade.
3. Set a **low monthly spend limit** on the workspace / key.
4. Add `ANTHROPIC_API_KEY=` + the key and `ASSISTANT_ENABLED=false` to
   `backend/.env` (never paste the key in chat); it turns true only when
   testing in Phase 2.5.
5. Recreate the backend container so it reads the new env
   (`docker compose up -d --force-recreate backend`).

Done when:
- the backend container has the variable (check by length/shape only,
  never print it).

### Phase 0.2 - Env plumbing
Steps:
1. Add to the root `.env.example` (no values, with comments) and to
   `DEPLOY.md` under Render's Environment list:
   `ANTHROPIC_API_KEY`, `ASSISTANT_ENABLED`, `ASSISTANT_ENGINE` (hybrid),
   `ASSISTANT_GLOBAL_DAILY_LIMIT` (100), `ASSISTANT_MONTHLY_TOKEN_CAP` (300000).
2. Add `@anthropic-ai/sdk` to `backend/package.json` (`npm install` in the
   backend container).
3. Confirm `.gitignore` still ignores `.env` / `.env.*`.

Done when:
- `npm ci` works in the backend; `git status` shows no `.env`.

---

## Phase 1 - Mockups

Purpose:
- agree on the chat page's look before any frontend code

### Phase 1.1 - Chat page options
Steps:
1. On a design canvas, draw 3–5 options of the assistant page in the
   notebook style (spiral page like Review Last Active Day / Task Archive):
   message notes, input row, send button, "?" guide, empty state.
2. Each option shows: a user message, an assistant reply, an action receipt
   with Undo, a "thinking…" state, an error/limit state.
3. Include a phone version (fits the screen, icon-only buttons).

### Phase 1.2 - Pick and refine
Steps:
1. The user picks one; refine colours, sizes and the receipt strip.
2. Note the chosen tokens/classes in `ai-assistant-plan.md` → Look.

Done when:
- one chosen design with desktop + phone artboards.

Status: **done 2026-12-14.** Chosen: A1 spiral notebook page. Desktop =
corner panel above a round button; ≤1023px = centred modal. Decisions in
`ai-assistant-plan.md` → Decisions and Look.

---

## Phase 2 - Backend, read-only (rules engine first, then Claude)

Purpose:
- a working `/api/assistant` that answers questions about the notebook,
  changing nothing; the free rules engine first, Claude added on top

### Phase 2.1 - Controller adapter
Steps:
1. `backend/src/assistant/callController.js`:
   `callController(handler, { user, body, params, query })` builds a fake
   `req` / `res` (`status()`, `json()`, `send()`), awaits the handler,
   resolves `{ status, data }`.
2. Check it with a mock handler (200 + json, 400 + json, thrown error).

Done when:
- a mock handler's status and json come back exactly.

Status: **done 2026-12-14** (5 checks: json, status+json, thrown error,
late response, double response).

### Phase 2.2 - Shared read tools
Steps:
1. `backend/src/assistant/tools.js`: one handler per tool, each calling the
   existing controller through `callController` and **trimming** the result
   (ids, titles, times, status, counts; capped lists):
   `list_tasks`, `get_last_active_day`, `get_day_plan`, `list_memos`,
   `get_stats`.
2. Each tool also exports a one-line description + a JSON input schema
   (the Claude engine builds its tool list from these; the rules engine
   ignores them).
3. Resolve "today" from the user's reset hour + the time zone sent by the
   client (same rule as `utils/resetCycle.js`).
4. Validate inputs (dates YYYY-MM-DD, times HH:mm, `validCategories`).

Done when:
- each handler, called directly with a test user, returns a small JSON.

Status: **done 2026-12-14** with stand-in controllers (trimming, caps,
filters, bad input, controller errors, the reset-hour "today" rule). The
real-database check happens through the route in 2.5, inside Docker.

### Phase 2.3 - Engine interface + rules engine (read intents)
Steps:
1. `engines/index.js`: `getEngine()` reads `ASSISTANT_ENGINE`
   (`rules` / `hybrid` / `claude`, default `hybrid`) and returns an object
   with `reply({ message, history, ctx })`. Hybrid = rules, then Claude
   when rules return `{ matched: false }`.
2. `engines/rules/when.js`: date/time phrases → `{ dateKey, start, end }`:
   today, tonight, tomorrow, weekday names, "next monday", "dec 20",
   "at 9", "9am", "9:30 pm", "5-6pm", "from 5 to 6", "in 2 hours".
   Unit-check with a table of phrases and a fixed "now".
3. `engines/rules/intents.js`: read intents with phrase patterns:
   - plan today / a day ("what's on my plan", "my schedule tomorrow")
   - what's left today ("what's left", "what do I still have")
   - last active day ("what did I miss", "yesterday")
   - streak / week ("my streak", "how was my week")
   - help / hello ("help", "what can you do", "hi") → examples, no tools
4. `engines/rules/index.js`: match → call the tool → write a short, friendly
   reply from a template; no match → `{ matched: false }` (in `rules` mode:
   a reply listing example phrases).

Done when:
- with `ASSISTANT_ENGINE=rules`, the read phrases above answer correctly
  and cost nothing; unknown phrasing gets the examples reply.

Status: **done 2026-12-14.** `when.js` passes 36 phrase checks; the engine
passes its scenario checks with stand-in controllers. Intents: help/hello,
plan at a time, what's left today, plan for a day, last active day, tasks
(open / done / missed), streak, stats, memos (with "about …" search).

**Unclear times (added with the user):** a time with no am/pm and nothing
else saying which ("at 9", "9:30", "from 5 to 6") is never guessed. The
engine replies "Did you mean 9:00 AM or 9:00 PM?" with
`clarify: { raw, original, options: [{ label, message }] }`.
- Clear without asking: am/pm ("9pm", "9 p.m."), 24-hour ("21:00", "0:30",
  "13-14"), a leading zero ("09:00"), or a part-of-day word ("tonight",
  "this morning", "evening", "dinner"); "noon" and "midnight".
- Ranges borrow am/pm from the other end ("5-6pm", "11-1pm" = 11am-1pm).
- The answer can be a chip (sends that option's full `message`), or typed:
  "am"/"morning", "pm"/"evening"/"night", or a full time ("9:30 pm").
- Unclear times in messages the rules don't handle (e.g. "add rice at 9")
  are asked about too, **before** any AI call.

### Phase 2.4 - Limits and budget guard
Steps:
1. `models/assistantUsageModel.js`: `{ key, dayKey, count, expiresAt }`,
   unique on `key + dayKey`; `key` = `user:<id>` or `net:<sha256(IP + salt)>`;
   TTL index on `expiresAt` (end of day + 1 day). Never store the raw IP.
2. `models/assistantBudgetModel.js`: `{ monthKey, tokens, messages }` and an
   app-wide day count.
3. `assistant/budget.js`:
   - `checkUser(user, ip)`: signed-in 10/day; guests 3/day counted on both
     their account and their network hash (blocked when either hits 3)
     → 429
   - `checkAi()` (only before a Claude call): `ASSISTANT_ENABLED`, monthly
     token cap, app-wide daily cap → 503 / 429
   - `recordAi(usage)`: add input + output tokens to the month
4. No guest-cleanup entry needed: `AssistantUsage` rows expire by their
   TTL index (they are keyed by `key`, not `userId`).
5. `express-rate-limit` on the route: 5 requests / minute / user.

Status: **done 2026-12-14** (checked with an in-memory stand-in for MongoDB).
- `budget.js`: `takeUserSlot(user, ip)` and `takeAiSlot()` take a slot
  **atomically** before the work and return `release()` to hand it back if
  the reply fails (so failed replies don't count, and two quick requests
  can't both slip past a limit). Also `remainingFor`, `recordAi`,
  `budgetReport`.
- Days are the app's calendar day (Asia/Manila); counters reset at midnight.
- Network key: HMAC-SHA256 of the IP with `ASSISTANT_IP_SALT` (optional) or
  `JWT_SECRET`; IPv6 is grouped by block like `express-rate-limit` does.
- `AssistantBudget` keys: `month:YYYY-MM` (tokens, AI messages; kept as a
  small spend log) and `day:YYYY-MM-DD` (app-wide AI messages; expires).
- `middleware/rateLimiter.js` → `assistantLimiter` (5 / minute / user).
- Checked: guest 4th message → 429; a new guest on the same network → 429;
  another network → allowed; next day → allowed; signed-in 11th → 429;
  release gives the slot back once; kill switch / missing key → 503;
  app-wide daily cap → 429; monthly token cap → 503 "until next month".

### Phase 2.5 - Route
Steps:
1. `controllers/assistantController.js`:
   - `ASSISTANT_ENABLED` false → 503 (and `GET /status` says off)
   - 400 when the message is empty or > 300 chars
   - `checkUser`, then `getEngine().reply(...)`
   - respond `{ reply, actions: [], clarify? }`; count the message on success
   - log `[Assistant] ok engine=<rules|claude> in=… out=…` (no text)
2. `routes/assistantRoute.js`: `POST /` and `GET /status`, auth + limiter.
3. Mount in `server.js`: `app.use("/api/assistant", assistantRoutes)`.

Done when (local, `ASSISTANT_ENABLED=true`, `ASSISTANT_ENGINE=rules`):
- "What's on my plan today?" and "How's my streak?" match the dashboard
- a guest's 4th message → 429, also after logging out and opening a new
  guest notebook on the same network; `ASSISTANT_ENABLED=false` → 503

Status: **done 2026-12-14**, tested on localhost (Docker, real Atlas data,
`ASSISTANT_ENGINE=rules`): plan for today, the AM/PM question and its "pm"
answer, guest 4th message → 429, new guest on the same network → 429,
301 characters → 400, empty → 400, no token → 401, `/budget` for a guest →
404, `/status` shows `{ enabled, limit, remaining, maxLength, isGuest }`.
- Added with the user: a clarifying question ("9:00 AM or 9:00 PM?") is
  **free**; its slot is handed back, only the answered message counts.
- `GET /api/assistant/budget` is for emails in `ASSISTANT_OWNER_EMAILS`
  (there is no admin role); everyone else gets 404.
- Testing tip: guest counts are shared per network and reset at midnight
  (Asia/Manila). To test again the same day, delete today's rows in the
  `assistantusages` collection in Atlas.

### Phase 2.6 - Claude engine (hybrid)
Steps:
1. `engines/claude/client.js`: SDK client from `ANTHROPIC_API_KEY`;
   `MODEL = "claude-haiku-5-5"` (Haiku only), `MAX_TOKENS = 800`,
   `output_config.effort = "low"`; no automatic retries.
2. `engines/claude/prompt.js`: short system prompt (under ~250 words):
   who it is, brief plain replies, act only through tools, never invent
   numbers, v1 reads + adds only, ask one question when something essential
   is missing; today's date and time zone injected per request.
3. `engines/claude/index.js`: `checkAi()` → call Claude with prompt + tool
   list (built from `tools.js`) + last 4 turns (~1,500 chars) → run tool
   calls (max 3) → final reply; `recordAi(usage)`; prompt caching on the
   prompt + tools if the API offers it for the model; provider error or
   no credit → "The assistant is resting for now".
4. Switch `ASSISTANT_ENGINE=hybrid`.

Done when:
- rule phrases still cost nothing (no tokens recorded)
- an unmatched question ("anything urgent this week?") is answered by
  Claude, and its tokens show in the month's budget record
- the console's usage page shows only those calls

Status: engine written and checked offline with a fake SDK (2026-12-14):
Haiku-only rule (Opus / Sonnet / Fable / other names refused), tool loop,
max 3 tool calls then a forced final answer (`tool_choice: none`), usage
recorded, provider error with nothing spent → slot handed back, budget
closed → "resting". Added `get_app_help` (notes in `assistant/appHelp.js`,
kept in step with `guides.tsx`). System prompt ~1,000 chars, tools ~1,500.
Live test with the real key: **done 2026-12-14** (localhost, hybrid).
- First try returned no text: the log showed `max_tokens:thinking`. Haiku
  5.5 thinks adaptively (default effort "medium") and the thinking used all
  300 tokens. Fixed with `effort: "low"` + `max_tokens` 800.
- "anything urgent this week?" → Claude, ~6 s, correct local deadlines
  (tool deadlines are now sent as the user's local "YYYY-MM-DD HH:mm").
- "write me a poem about cats" → politely declined (notebook only).
- How-to questions ("how does the streak work?", "what is reset hour?",
  "how do I add a memo?") are now answered **free** by the rules engine
  from `appHelp.js`; "how's my streak?" still gives the user's streak.
- Local testing setting: `ASSISTANT_GUEST_DAILY_LIMIT` /
  `ASSISTANT_USER_DAILY_LIMIT` (AI) and `ASSISTANT_GUEST_FREE_LIMIT` /
  `ASSISTANT_USER_FREE_LIMIT` (quick questions) raise the per-person limits
  (leave unset on Render).

### Phase 2.7 - Hardening before the frontend (2026-12-15)
Found while reviewing for cases like the thinking one:
- **Empty answer** (thinking used `max_tokens`, or no text): the person's
  message is handed back, tokens are still recorded, reply "I couldn't
  finish that one. Try asking a shorter way."
- **Time limit**: the whole Claude reply (all rounds) is capped at **25 s**;
  each call gets only the time left; no new call with < 4 s left.
- **Refusal** (`stop_reason: "refusal"`): a friendly "I can only help with
  your notebook" line instead of a blank.
- **Cut-off answer** (`max_tokens` with some text): shown with "…".
- **Failure words by cause** (2026-12-15, after an `APIConnectionError`
  in local testing): connection / timeout → "Todo-kun couldn't connect just
  now"; 429 / 529 / 5xx → "Todo-kun is a bit busy right now"; anything
  else (no credit, key problem) → "resting". Still no retries (cost rule);
  a failed call is never charged and the message isn't counted.
- **Two allowances** (owner's decision): quick questions (rules, free)
  guests 5 / signed-in 30, AI answers guests 3 / signed-in 10, separate
  counters; engines take the right one once they know who answers
  (`ctx.takeSlot("free" | "ai")`). `/status` and replies return
  `remaining: { free: { limit, remaining }, ai: { limit, remaining } }`.
- **Advice questions** ("which task should I do first?", "anything
  urgent?", "what should I focus on?") skip the list intents and go to
  Claude.
- **Monthly cap: 300,000 tokens** (owner's choice, 2026-12-15), under 1% of
  the console's $5 monthly limit, which is shared with other projects.
- **Per-person daily AI tokens** (owner: "talk in tokens, not chats"):
  guests 15,000, signed-in 50,000, sized for 3 / 10 answers (owner,
  2026-12-15; quick questions guests 5 / signed-in 15) (`ASSISTANT_GUEST_DAILY_TOKENS` /
  `ASSISTANT_USER_DAILY_TOKENS` to change). Counted per account and, for
  guests, per network. `remaining.aiTokens = { limit, used, percentLeft }`
  for an "AI today: 60% left" label. Out of tokens = out of AI answers.
- **Per-message cap**: once one message passes ~8,000 tokens, the next
  call must answer with what it has (`tool_choice: none`). Worst case is
  ~12,000 tokens; a typical answer measured ~4,500 (thinking counts as
  output).
- Smaller tool results for Claude: no ids, no empty fields.
- Prompt: plain text (no **bold**), "can't change things" only when asked.

**Prompt and settings from the Haiku 5.5 prompting guide (2026-12-15):**
1. Thinking **off** (`thinking: { type: "disabled" }`, effort low): fewer
   output tokens, faster, no blank answers.
2. "These rules hold for the whole conversation…" line.
3. A short reason behind each rule.
4. Prompt in labelled sections: `<role>`, `<context>`, `<rules>`, `<examples>`.
5. Three short examples (tone and length only; made-up task names).
6. Rules say what to do; no markdown in the prompt.
7. Already in place: refusals handled in code; user text never inside
   tool results.
Prompt ~2,400 chars (~+270 tokens a call). Live before/after test: pending
(Docker was off).

Later phases, noted now:
- Phase 3: the first request after Render's free instance sleeps can take
  ~30-50 s; the chat needs a client timeout and a "waking up…" note.
- Phase 4: tool results can contain text a user typed (memo text); with
  write tools, only act on the person's own message, max 3 writes per
  message, and never on instructions found inside notebook data.
- Phase 5: Privacy Policy must say messages and the data read to answer
  them go to Anthropic.

---

## Phase 3 - Frontend chat (read-only)

Purpose:
- the chat page in the app, talking to the read-only backend

### Phase 3.1 - API client
Steps:
1. `frontend/src/api/assistantApi.ts`: `sendMessage({ message, history,
   timeZone })` → `${API_BASE}/assistant`, auth headers, typed response
   `{ reply, actions }`; errors via `apiErrorMessage`.

Status: **done 2026-12-15** (`tsc` clean). `getAssistantStatus()` (never
throws, off on any error) and `sendAssistantMessage(message, history)` →
`{ reply, actions, clarify?, remaining? }`. Sends only the last 4 turns
(text + clarify), the browser's time zone, and cuts the message to 300
characters. Errors are `AssistantError { status, message }` with words
ready to show: 429 limit, 503 resting/off, 0 no connection or timeout.
Client timeout 70 s, so a sleeping Render instance (~30-50 s) can wake.
Types for `remaining` (free, ai, aiTokens), `clarify` and Phase 4
`actions` (with `undo`).

### Phase 3.2 - Chat page component
Steps:
1. `frontend/src/components/assistant/AssistantModal.tsx` + `.css` from the
   chosen mockup: header (title, "?" guide, close), message list, input,
   send button.
2. State: messages in an app-level provider (survive page changes, cleared
   on reload/logout); no browser storage.
3. Sending: append the user note, show "thinking…", disable send; on reply
   append the assistant note; on error show the error toast and keep the
   typed text.
4. Enter sends, Shift+Enter new line; auto-scroll to the newest note.
5. **One typing box**: message field, "0/300" counter, usage ring and
   paper-plane send button inside the same rounded box.
   **Usage ring** in the typing bar, just before the send button, like
   Claude's context ring: fills with today's AI token use
   (`remaining.aiTokens`, from `/status` and every reply). A `<button>`;
   hover (desktop) or click / tap opens a **usage details** card: AI
   today % used, AI answers left (2 of 3), quick questions left (4 of 5),
   "Resets at midnight" (+ "Sign up for more" for guests). Esc / outside
   click closes it. Green < 70%, amber 70–89%, red 90%+.
   `AssistantUsageRing.tsx` (+ its card).
6. A reply with `clarify` shows its options as dashed chips under the
   note ("9:00 AM" / "9:00 PM"); a chip sends `option.message`. Keep the
   `clarify` object on that assistant turn in the `history` sent back, so a
   typed "pm" works too.
5. Lazy-load it from `SignedInModals.tsx`; open via the modal context.

Status: **built 2026-12-15** (`tsc` clean), live check by the owner in
their browser (the Claude browser pane can't reach :3500 from :5175).
- `components/assistant/AssistantWidget.tsx` + `.css`, mounted in
  `SignedInModals.tsx` (stays mounted across pages, gone on logout, so the
  chat survives page changes and clears on reload / logout).
- `AssistantUsageRing.tsx`: ring + "0/300" stacked, in the typing box;
  hover (fine pointer) or click opens the usage card (AI % used, AI answers
  and quick questions left with their own small %); Esc / outside closes.
- Greeting with 3 suggestion chips; clarify chips on the latest note only;
  "Thinking…" dots, after 8 s "Waking the helper up…"; error / limit notes
  are red slips and are never sent back as history; typed text is kept on
  error; Enter sends, Shift+Enter new line; Esc closes.
- `guides.tsx`: new `assistant` guide (the "?" in the title).
- Icons: `Send` (PiPaperPlaneTilt), `Assistant` (chat bubble).

### Phase 3.3 - Entry points
Steps:
1. A round floating button, bottom-right, on every signed-in page
   (rendered once in `Layout`), with a tooltip. Desktop opens the corner
   panel above it.
2. Phones/tablets (≤1023px): the button sits above the bottom tab bar and
   opens the centred modal.
3. Hide both when the backend says the assistant isn't configured
   (503 on a cheap status call, or a flag from `/api/user`).

### Phase 3.4 - Responsive check
Steps:
1. Phone (375px): fits the screen, input above the keyboard, icon buttons.
   The input shows a character counter (max 300).
2. Tablet (768px) and narrow desktop (1024px): sizes per
   `ui-responsive-layout-rules.md`.
3. Dark mode colours.

Done when:
- a guest can ask "what's left today?" from the phone bar and get an answer.

---

## Phase 4 - Add tools (write)

Purpose:
- the assistant can add tasks, plan blocks and memos, each with a receipt and Undo

### Phase 4.1 - Backend write tools
Steps:
1. Shared tools: `create_task` → `taskController.createTask` (title,
   category, optional deadline, colour default).
2. `add_plan` → `dailyPlanController.createDailyPlanEntry`; on overlap,
   return the conflict to Claude (never overwrite in v1).
3. `create_memo` → `memoController.createMemo` (note or list).
4. Each returns an **action**: `{ type, id, label, when, undo: { method,
   path } }`; the controller collects them into `actions`.
5. Rules engine: add intents for "add …", "remind me to …", "plan … from
   … to …", "memo: …", using `when.js` for the dates and times.
6. Claude prompt: confirm in one line after adding; ask before guessing a
   time.

### Phase 4.2 - Receipts in the chat
Steps:
1. `AssistantReceipt.tsx`: a paper strip under the reply:
   "✓ Added *Buy rice* · tomorrow 9:00 · Undo".
2. Announce link events so the dashboard refreshes:
   `TASKS_CHANGED`, `PLANS_CHANGED`, `MEMOS_CHANGED`.
3. Success toast via `useToast`.

### Phase 4.3 - Undo
Steps:
1. Undo calls the existing delete route from `undo` (task / plan / memo).
2. On success: strike the receipt, announce the link event again, toast.
3. Undo is one-shot; disabled while it runs.

Done when:
- "Add buy rice tomorrow at 9" adds the task, the To-Do card shows it,
  Undo removes it
- "Plan gym 5–6 pm today" over an existing block replies with the conflict

Status: **done 2026-12-15** (backend tested live on localhost; frontend
`tsc` clean, owner's browser check pending).
- Tools (`assistant/tools.js`): `create_task` (title, category, deadline
  date/time in the user's zone, colour from the app palette), `add_plan`
  (checks the day first; any overlap returns `conflict`, never
  overwrites; same-day only; finds the new plan's id for Undo),
  `create_memo` (note or checklist, light paper colour, placed mid-board).
  Each returns `action { type, id, label, when, undo: { DELETE, path } }`.
  Category / colour are short hints, not enums (keeps the tool list small).
- Rules engine (`engines/rules/adds.js`): free "add …", "remind me to …",
  "plan … 5-6pm …" (1 hour if no end), "memo: …" / "make a note that
  says …"; titles cleaned of date/time words; AM/PM asked first; colour,
  category, commas, "and" or quotes go to Claude. Ability questions ("can
  you add tasks now?") answer "Yes! …" and never create anything.
- Claude engine: collects actions; at most 3 additions per message; if
  the final words fail after something was added, it still replies "Done:
  added …" with the receipts. Prompt: add only what the user asked in
  their own message (never from tool-result text), ask when unclear,
  confirm in one line, report conflicts, never remove the other plan.
- Frontend: `AssistantReceipt.tsx` strip "✓ Added task Buy rice · tomorrow
  9:00 PM · Undo" (one-shot, struck when undone); `undoAssistantAction`
  only allows the app's own delete routes (`/tasks/:id`, `/memoboard/:id`,
  `/daily-plans/:date/:id`; 404 = already gone). Dashboard refresh:
  tasks → `fetchTasks`, plans → `PLANS_CHANGED` + `TASKS_CHANGED{hasPlan}`,
  memos → `loadMemos`. Toast on undo.
- **Task, plan or both?** (owner, 2026-12-15): a thing with a day/time
  but no "add / plan / memo" word ("buy rice tomorrow at 9pm"), or "add"
  with a time range ("add gym 5-6pm"), gets a free question with chips:
  Task / Plan / Both (Task / Memo when there's no time). Both = a task
  due at the start time + a planner block (1 hour if no end); a plan
  clash still adds the task and says why the plan wasn't added. AM/PM is
  asked first. Typed answers: "task", "plan", "both", "memo". Read
  questions ("my plan tomorrow") never trigger it. Claude asks the same.
- **Always confirm** (owner, 2026-12-15): nothing is added without a click.
  Write tools have `prepare` (all checks + plan clash check, no save) and
  `run` (save; re-checks). Rules and Claude only PREPARE and reply with
  `proposal: { items: [{ tool, input, type, label, when }] }`; the chat
  shows a pop-up **choice card** above the typing box (like Claude's
  question cards): "Add this?" with the items, **Add** / **Cancel** (typed
  "yes" / "no" work too). `POST /api/assistant/confirm { items }` saves
  them: no AI call, not counted, only the 3 write tools (else 400),
  max 3 items, then receipts with Undo. The same card shows choices
  (9:00 AM / 9:00 PM, Task / Plan / Both) as numbered buttons; inline
  chips under notes were replaced by it. Live: asking added nothing
  (21 → 21 tasks), Add saved it (22); Claude prepared "Prepare slides"
  (purple, work, Fri 3 PM) without saving.
- **Claude-style options** (owner, 2026-12-15): the "what is it?" question
  is now "Add "Buy rice" to:" with numbered options, each with a one-line
  description: **To-Do task** ("On your To-Do list, due tomorrow at 9:00
  PM"), **Daily Plan** ("A block in your Daily Planner, tomorrow 9–10
  PM", only when there's a time), **Memo** ("A note on your Memo Board").
  The best guess is listed first and marked **(Recommended)**: a time
  range → Daily Plan, otherwise To-Do task. Every card ends with a **"Type
  something else…"** row (sent as a normal message); the confirm card has
  "Or type a change…". Typed answers: task / to-do / plan / memo / note.
- Live: rules added task / plans / memo in 0.5–1 s; Claude added "AI
  Implementation" in orange under Work due Friday (3.2 s); Undo deleted
  the task; a clashing plan (rules and Claude) added nothing.

### Phase 4.4 - Polish from real use (2026-12-15)
Status: **done** (offline rule tests, `tsc` clean, live checks on localhost).
- **Add card = a mini form**: title, category (the app's dropdown), colour
  (memos: paper + pin), plan Start / End (the app's time wheel, opened in
  the chat panel), description in the bottom row; several items step
  1/3 -> Next -> 3/3 -> Add. Plans always open the card with the times that
  were given filled in (none, start only, end only, both).
- **Rules learned**: "create a task for me and name it "X"", "make me a
  task / plan to…", quoted titles, start + end / "deadline" / "for 2
  hours", checklist memos ("memo groceries: eggs, milk, and rice"),
  several adds in one message (limit 3, said plainly), chit-chat dropped
  from titles ("thanksss", "for me"), past times refused, "today or
  tomorrow?" asked when the time has passed, plans past midnight split,
  follow-ups like "for tomorrow then", a missing title asked for, no
  repeating items (presets / routines suggested), duplicates asked.
- **Clash card**: one short line, ONE picture (planner's ConflictTimeline
  with names), compact choices: make room, fit in the free part, move
  (or the nearest shorter gap), choose which plans (checklist), pick
  another time. Undo of a replace restores the trimmed plans.
- **Free answers**: thanks, one task's status (with its plan time), search
  across tasks / plans / memos, a whole memo, task lists with the date,
  yesterday's done + missed, categories, privacy and terms summaries.
- **Claude**: must call a tool for add requests (never asks in words),
  never uses placeholder titles, never denies what the app added, lists
  in bullets in the app's order, "end of today" = due today.
- **Time Format** setting (12h / 24h) used everywhere, Todo-kun too.

---

## Phase 5 - Polish and docs

### Phase 5.1 - Guide
Status: **done** (the "assistant" guide in guides.tsx, 2026-12-15).
Steps:
1. Add an `assistant` entry to `components/common/guide/guides.tsx`:
   what it can do, examples, daily limit, that it can't edit/delete yet.

### Phase 5.2 - Privacy Policy
Status: **done 2026-12-15**: section 6 says when a message needs AI it and
the notebook bits needed go to Anthropic; only counts are kept, never
message text; don't type passwords. Todo-kun answers privacy / terms
questions from summaries in `appHelp.js` (keep them in step).
Steps:
1. In the Privacy Policy (`LegalDocumentModal`), add: assistant messages
   and the notebook data read to answer them are sent to Anthropic to
   produce a reply; nothing is used to train models by ToDoHi; logs hold
   no message content.

### Phase 5.3 - README and deploy
Status: README "Todo-kun (AI helper)" section **done 2026-12-15**;
Render variables: the owner sets them (see DEPLOY.md), then the live check.
Steps:
1. README: an "AI Assistant" section (what it does, the env variable).
2. `DEPLOY.md`: Render env `ANTHROPIC_API_KEY`.
3. User adds the variable on Render, redeploys; smoke test on the live site
   as a guest.

### Phase 5.4 - Final checks
Steps:
1. tsc, `node --check`, `npm run build` in the frontend container.
2. Phone / tablet / 1024px / desktop, light and dark.
3. Limits: 429 message shows nicely; missing key hides the buttons.

Done when:
- live site: guest asks, adds, undoes; numbers match the dashboard.

---

## Phase 6 - After v1 (later)

- 6.1 Streaming replies (server-sent chunks, typing effect).
- 6.2 Edit / tick / move tools, with the danger confirm card for anything
  destructive (delete, replace a day, many at once).
- 6.3 Voice input with the browser's speech recognition (Chrome / Edge /
  Safari), optional read-aloud.
- 6.4 Saved chat history per user (opt-in), with a "clear" button.
