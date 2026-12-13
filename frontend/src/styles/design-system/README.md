# ToDoHi design system

The single source of truth for how things are measured, written, typed into and clicked in ToDoHi.
It is loaded once by `src/index.css`, so every component can use these classes without importing anything.

| File | What it owns |
|---|---|
| `layout.css` | The book frame: `--table-gap`, `--book-frame-pad`, `--book-inner-pad` (every page uses these) |
| `rule.css` | The paper ruling: `--rule` (line spacing), `--control-gap-ratio`, `.ruled-paper`, `.rule-scope`, row helpers |
| `typography.css` | Text sizes that fit the ruling: `.type-display`, `.type-note`, `.type-body` |
| `fields.css` | Every input (Fountain Pen look): text, number, multi-line, dropdown, pop-up menu, bottom sheet, toggle, messages |
| `buttons.css` | Every button (Leather Tab look): the `.btn` API, plus the older class names kept working |

## The spacing standard

Full rules, row budgets and a verification script: **`context/ui-paper-spacing-rules.md`** (project root). In short:

Everything on lined paper is measured in **rows** of `--rule` (40 px; 44 px on touch screens).

- Heights, paddings and gaps are whole rows. Never a stray `10px`.
- **Text** sits centred inside one row. Every text class has `line-height: var(--rule)`.
- **Field inputs and buttons** take a **two-row slot** and sit centred on the ruled line between those rows, with free space above and below (`--control-gap-ratio`, standard 0.25 of a row). They never fill the whole slot.
- To change spacing anywhere, change the tokens in `rule.css`. Nothing else.

```
───── line ─────   Label, centred           1 row
───── line ─────
   free space
 ┌────────────┐
 │  control   │ ← centred on the line      2-row slot
 └────────────┘
   free space
───── line ─────   Next text, centred       1 row
```

## Building a ruled form

```html
<div class="ruled-paper rule-pad">          <!-- lines + one empty row top and bottom -->
  <h2 class="type-display type-center">Welcome Back</h2>                    <!-- 1 row -->
  <p class="type-note type-center type-balance">Open your planner…</p>       <!-- 1 row (wraps only if narrow) -->

  <div class="field">
    <label class="field-label" for="email">Email</label>                    <!-- 1 row -->
    <div class="field-control">                                             <!-- 2-row slot -->
      <UserIcon class="field-icon" />
      <input id="email" class="field-input" type="email" />
    </div>
  </div>

  <button class="btn btn--primary btn--block">Sign In</button>              <!-- 2-row slot, no spacer needed -->
</div>
```

## Fields

| Need | Markup |
|---|---|
| Text / email / password | `.field-control` > `.field-icon` + `input.field-input` (+ `button.field-adornment`) |
| Number | add `.field-control--number` |
| Multi-line | `.field-control.field-control--multiline` > `textarea.field-input`, `style="--field-rows: 4"` |
| Dropdown (DDM) | trigger `button.field-control.field-select[aria-expanded]` + `.field-select-caret`; list `.field-menu` > `.field-menu-item[aria-selected]` |
| Bottom sheet / pop-up | `.field-sheet-backdrop` + `.field-sheet.ruled-paper` > `.field-sheet-handle` (centred card on wide screens) |
| Toggle | `button.field-toggle[role=switch][aria-checked]` > `.field-toggle-thumb` |
| Error / success / hint | `.field-message.field-message--danger` / `--success` / `--hint` |

## Buttons

`.btn` + one variant: `btn--primary`, `btn--secondary`, `btn--danger`, `btn--success`, `btn--info`, `btn--ghost`, `btn--link`.
Sizes: default (two-row slot), `btn--block`, `btn--icon` (square, same slot), `btn--tall` (three-row slot).

Older names (`btn-primary-rect`, `btn-secondary-rect`, `icon-btn-square`, `btn-primary`, …) still work. Move components to `.btn` as you touch them.

## Button colour roles

Each colour means one kind of action, everywhere in the app.

| Colour | Variant | Means | Used for |
|---|---|---|---|
| Green | `btn--success` | Create or confirm something good | Add Task, add memo, add plan, Save, Done, OK, Confirm order, Plan today |
| Red | `btn--danger` | Something gets lost | Delete, Delete selected, Clear history, Reset data, Log out, Remove photo, entering delete mode |
| Cover colour | `btn--primary` | The main way forward | Sign In, Register, Open planner, Apply, the one main action that isn't adding or saving; also a mode toggle while it's on |
| Tan | `btn--secondary` | A tool on this page | Filters, Rearrange, Sort, layout toggles, Edit, Close (×), Try as guest |
| Teal | `btn--info` | Look, don't change | Help/guides, View archive, View history, Show all stats |
| No leather | `btn--ghost` / `btn--link` | Step back | Cancel, Clear all, Back, Skip, inline links |

Rules:

1. One green or cover-colour button per area (form, modal footer, card). Everything else is tan, ghost or link.
2. Red only when something is actually lost. An irreversible delete also asks for confirmation; the confirm button there is red too.
3. A mode that's on (Rearrange, Delete mode) turns its toggle cover-colour, never red or green.
4. Cancel is never coloured: ghost, beside the main button.
5. Footer order: quiet actions on the left (Clear all, Cancel), the main action on the right.

Reference: the To-Do card (`components/dashboard/TodoPreview.tsx`) and its filter modal.

## Already using it

- Cover page (sign in / register): `pages/CoverPage.tsx`, `components/cover/*`

## Scaling the rule for one box

A box can set its own `--rule` (for example to fit the screen height) and add the class `rule-scope`. Every size derived from the rule (control height, display/note/body text) is then recomputed inside that box, so alignment stays exact. `--rule-base` is the normal full size (40px, or 44px on touch screens) to cap against. See `.cover-card` in `pages/CoverPage.css`.
