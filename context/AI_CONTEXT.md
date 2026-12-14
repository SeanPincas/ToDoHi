# AI Context — ToDoHi 

## Purpose

This file stores long-term AI development context for the ToDoHi project. 

AI coding agents do not reliably remember previous sessions, design decisions, or architectural preferences. Because of that, important project rules must live in documentation files and be referenced before implementation work.

Before making changes, AI agents should read this file together with the relevant domain-specific files in `/docs`.

## Project Identity

ExTra is a personal finance and expense tracking dashboard.

The project is currently in active development. The application already has working authentication, a dashboard shell, live finance entry workflows, account settings, reminders, notifications, and backend stats support.

The right panel and analytics features are the current major focus area.

## Development Philosophy

The project should be built incrementally.

Prefer small, testable changes over large rewrites.

When modifying existing files:

- preserve working behavior
- avoid unnecessary rewrites
- keep logic modular
- keep TypeScript types clear
- prefer readable beginner-friendly code
- avoid clever abstractions unless they clearly reduce complexity

## AI Editing Rules

When acting as an AI coding agent:

- Modify files in-place when tool access exists.
- Do not print full code unless requested.
- Prefer focused diffs over full rewrites.
- Scope changes to relevant files only.
- Do not scan or modify unrelated areas unless needed.
- Ask if structure is unclear.
- Do not guess file architecture.
- Stop when the requested task is complete.

## Output Style

Default output should be concise.

Use:

- short status updates
- changed file list
- brief explanation only when needed

Avoid:

- filler
- repeated context
- unnecessary long explanations
- dumping full files unless requested

## User Prompt Structure

The preferred task format is:

```txt
Context: [project / stack / situation]
Goal: [what should be done]
Constraints: [rules, limits, preferences]
Output: [format: code / bullets / diff / explanation]
Task: [first action]
```


## AI Assistant Feature: Billing and Cost Rules (permanent)

ToDoHi's in-app AI assistant is a portfolio demo, not a paid product. These
rules apply to any work on it, whatever the implementation docs say (those
docs, e.g. `context/ai-assistant-plan.md` and `ai-assistant-phases.md`, may
be deleted later; this section stays).

How Anthropic API billing works (checked 2026-12-14, support.claude.com):
- The Claude API is billed through prepaid usage credits: credits are bought
  first, and usage is taken from that balance.
- When the credits run out, API calls stop working. There is no surprise
  bill afterwards.
- Auto-reload is the only thing that buys more credits automatically (when
  the balance falls below a set amount). It is OFF unless turned on.
- Failed API calls are not charged.
- Purchased credits expire one year after purchase and are non-refundable,
  so buy only a small amount.
- The API console is separate from Claude Pro / Max / Team subscriptions.
  The assistant needs no subscription.

Rules (never break these):
- **Haiku only, never higher (absolute rule, set by the owner 2026-12-14).**
  The assistant uses a Claude Haiku model and nothing larger: never Sonnet,
  Opus, Fable, Mythos or any other bigger or pricier model, not even "just
  to try" or for one feature. The code enforces it
  (`backend/src/assistant/engines/claude/client.js` refuses any model name
  that isn't `claude-haiku-...`). Do not loosen that check, and do not
  suggest a bigger model; if Haiku can't do something, make the request
  simpler instead.
- Prepaid credits only. Auto-reload stays OFF. A low monthly spend limit is
  set in the Anthropic console.
- Never suggest a subscription, a plan upgrade, monthly invoicing or turning
  auto-reload on.
- The API key lives only on the backend (`backend/.env`, Render Environment).
  Never in the frontend, the repo, logs or chat. If a leak is suspected:
  delete the key in the console and create a new one.
- Worst case must always be: the most the owner can lose is the small
  prepaid balance.
- In-app caps stay in place: on/off switch (`ASSISTANT_ENABLED`), app-wide
  daily message cap, app-wide monthly token cap, per-user daily caps
  (guests lowest), per-minute rate limit.
- Keep every request cheap: smallest suitable model, short `max_tokens`,
  short system prompt, short history, trimmed tool results, few tool calls,
  no automatic retries.
- Log token counts only, never message text.
