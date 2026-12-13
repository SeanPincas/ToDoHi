# AI Assistant: plan (future feature, not started)

Status: **idea / planned, not built.** Nothing in the code yet. This file keeps
the plan so a future session can start from it.

## The idea

A small chatbox assistant inside ToDoHi, with voice messages. Its value is
**acting on the user's notebook**, not general chat:

- "Add *buy rice* for tomorrow at 9" → a To-Do task
- "What's left on my plan today?" → reads today's Daily Plan
- "Move gym to 6 pm" → edits a plan (same overlap rules as Add Plan)
- "Make a memo of these notes" → a memo
- "How's my streak?" → reads stats (80% rule, longest streak)

## How it would work

### Architecture (non-negotiable)

- **The API key lives only in the backend** (`backend/.env`), never in the
  frontend or the repo.
- Frontend → new backend route `POST /api/assistant` (auth required) → AI
  provider. The route streams the reply back.
- The model gets a **small set of tools** that call the existing controllers
  (not new logic):
  - tasks: create, list (today / last active day), tick / untick, edit
  - daily plans: list a day, add a plan, move / edit a plan
    (reuse `addPlanToDay` and `overwriteExistingPlans`, so overlaps behave
    exactly like the Add Plan conflict card)
  - memos: create, list
  - stats: streak, longest, this week's numbers
- **Destructive actions never run silently**: delete, replace a day, delete
  many → the assistant returns a *confirm* item the UI shows as a flash card
  (danger version) before anything happens.
- Every action the assistant takes is shown as a receipt in the chat
  ("✓ Added *Buy rice*, tomorrow 09:00 · Undo") with an Undo where possible.
- After an action, the frontend announces the matching link event
  (`TASKS_CHANGED`, `PLANS_CHANGED`, `MEMOS_CHANGED`) so the dashboard
  refreshes.

### Voice

- **Speak to it**: a mic button in the chat input.
  - Option A: browser Web Speech API (`SpeechRecognition`): free, no server,
    works in Chrome / Edge, **not Firefox**.
  - Option B: record audio (`MediaRecorder`) and transcribe on the server:
    works everywhere, small cost per message.
- **It talks back** (optional): browser `speechSynthesis`, free, behind a
  speaker toggle (off by default).

### Safety, cost, privacy

- **Rate limit** per user per day (stricter for guests, or guests excluded).
- Cap message length and conversation length sent to the provider.
- Send only what a request needs (today's tasks / plans), not the whole
  history.
- Update the **Privacy Policy** (LegalDocumentModal): messages and the data
  the assistant reads are sent to the AI provider.
- Log errors, never message content.

## Look (follow the design system)

- Opened from a new button on the bookmark rail (and maybe the dashboard).
- A chat card in the flash-card style: messages as notes on ruled paper,
  the user's on the right in the cover colour, the assistant's on the left
  in cream; a stitched mic button; a "?" GuideButton explaining what it can do
  (add a `assistant` entry to `components/common/guide/guides.tsx`).
- Action receipts as small paper strips; confirms as the danger flash card
  (`DeleteConfirmModal.css` look).
- Buttons: design-system `.btn` (compact sizes, see `ui-button-standards.md`);
  fields: design-system `.field-*`.

## Decisions still open (ask the user before building)

1. **Provider**: Anthropic Claude API (good at tool use) or another the user
   already has a key for. Needs an API key + billing account.
2. **Voice input**: free browser speech (Chrome / Edge only) or server
   transcription (all browsers, small cost).
3. **Guests**: assistant with a small daily limit, or signed-in users only.
4. **Scope of v1**: read + add only, or also edit / tick.

## Suggested phases

1. Mockups of the chat card (5 options on a design canvas, as with the other
   UI work).
2. Backend: `/api/assistant` route, provider client, rate limit, the tools
   (read-only first).
3. Frontend: chat card, streaming replies, receipts.
4. Write tools (add task / plan / memo) + Undo + link events.
5. Voice input (and optional read-aloud).
6. Edit / tick tools and confirm cards for destructive ones.
7. Privacy Policy text, README section, guide entry.
