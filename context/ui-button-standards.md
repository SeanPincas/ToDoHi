# UI Button Standards

## Project

ToDoHi — notebook-on-a-wooden-table design.

## Purpose

One standard for every button in the app: which colour a button gets (by what it does), how it is built, and how its label lines up. Read this before adding or restyling any button.

## Status

Standard. Reference implementation: the To-Do card (`frontend/src/components/dashboard/TodoPreview.tsx`) and its filter modal (`TodoFilterModal.tsx`).

## The Button: Leather Tab

- Class: `.btn` + one colour variant (`frontend/src/styles/design-system/buttons.css`).
- Look: leather grain over a dye, cream dashed stitch inside (`::before`).
- Sizes:
  - On ruled paper: default is the 2-row slot (see `ui-paper-spacing-rules.md`); `btn--tall` is a 3-row slot.
  - Everywhere on the dashboard and in modals: ONE height for every button (main actions, tools and icon buttons alike): `--index-card-control-h` = 38px, label 16px, icons 16px (`--btn-icon-size`), no row margins. Icon buttons are 38px squares. Inside a ruled row slot the button is centred in the slot.
  - `btn--block` (full width), `btn--icon` (square), `btn--corner` (pinned in a corner, e.g. a close button).
- Older classes (`btn-primary-rect`, `btn-danger-rect`, `icon-btn-square`, …) still work but are being migrated. Move a component to `.btn` whenever you touch it.

## Button Geometry (the rule every button follows)

The book is seen from straight above, so a button is perfectly even: nothing is offset, nothing leans to one side.

| Token | Value | Meaning |
|---|---|---|
| `--btn-stitch-inset` | 3px | leather edge → stitch, the same on all four sides |
| `--btn-stitch-width` | 1.5px | the dashed stitch line |
| `--btn-stitch-gap` | 4px | stitch → content: always kept clear on every side |
| `--btn-pad` | inset + width + gap (8.5px) | the button padding, the same on all four sides |

Rules:

1. Padding is `--btn-pad` on all four sides of every button (text, icon, block, corner, inside cards). No side gets more or less.
2. The stitch is drawn under the content (`z-index: 0`, no clicks) at `--btn-stitch-inset` from every edge. Nothing overrides one side of it.
3. Content never crosses into the stitch: icons are capped at the clear space inside it (`max-width/max-height: 100%`).
4. Shadows are even all round: an inner rim, a soft inner shade, a faint outline and a soft outer glow. No offset shadows, no lip, no lift on hover, no drop on press.
5. Labels: every text label is a `<span>`. Only the span moves down by `--btn-label-nudge` (0.12em, for Kalam); icons and badges are not moved. This is the only allowed offset, and it moves letters, not padding.
6. To change the look, change the tokens, never a single button.

## Colour Roles

Each colour means one kind of action, everywhere in the app.

| Colour | Variant | Means | Used for |
|---|---|---|---|
| Green | `btn--success` | Create or confirm something good | Add Task, add memo, add plan, Save, Done, OK, Confirm order, Plan today |
| Red | `btn--danger` | Something gets lost | Delete, Delete selected, Clear history, Reset data, Log out, Remove photo, entering delete mode |
| Cover colour (user's leather) | `btn--primary` | The main way forward | Sign In, Register, Open planner, Apply, the one main action that isn't adding or saving; also a mode toggle while it's on |
| Tan | `btn--secondary` | A tool on this page | Filters, Rearrange, Sort, layout toggles, Edit, Close (×), Try as guest |
| Teal | `btn--info` | Look, don't change | Help and guides, View archive, View history, Show all stats |
| White leather (ghost) / plain link | `btn--ghost` / `btn--link` | Step back | Cancel, Clear all, Back, Skip, inline links |

## Rules

1. One green or cover-colour button per area (a form, a modal footer, a card). Everything else is tan, ghost or link.
2. Red only when something is actually lost. An irreversible delete also asks for confirmation, and the confirm button there is red too.
3. A mode that's on (Rearrange, Delete mode) turns its toggle cover-colour, never red or green.
4. Cancel is never coloured: ghost (a white stitched leather tab with ink stitching), placed beside the main button.
5. Footer order: quiet actions on the left (Clear all, Cancel), the main action on the right.
6. Icon-only buttons get a `data-tooltip` (project tooltip) and an `aria-label`; no native `title`.

## Do

- Pick the colour from what the button does, using the table above.
- Use `.btn` variants; never hand-colour a button in component CSS.
- Give every button `type="button"` unless it submits a form.

## Do Not

- Don't use red for anything that loses nothing.
- Don't put two green or cover-colour buttons in the same area.
- Don't colour Cancel.
- Don't use a colour just for decoration.

## Checklist for a New Button

- [ ] Colour matches its role.
- [ ] Only one main (green or cover-colour) button in its area.
- [ ] Size fits where it sits (ruled paper slot, or card size).
- [ ] Icon-only: `aria-label` and `data-tooltip`.
- [ ] Equal padding (`--btn-pad`) on all sides; label in a `<span>`; no one-off offsets.

## Switch (on / off)

One switch design everywhere: a **stitched leather strap with a brass stud and a label**.

- Component: `frontend/src/components/common/switch/Switch.tsx`. Styles: `design-system/switch.css` (`.switch`, `.switch-label`, `.switch-stud`, `.switch--sm`).
- Off: tan leather, stud on the left, the off-label on the right. On: success green, stud on the right, the on-label on the left.
- Always labelled. Default "On" / "Off"; use the words of the setting when clearer ("Done" / "Ongoing").
- Same geometry rules as the buttons: inset dashed stitching, even shadow (top view, no lip), hover brightens, press darkens, 30px tall (24px `--sm` for tight rows).
- Disabled: faded and not clickable, but still focusable. The reason shows in the project tooltip (`disabledReason`), e.g. "Missed tasks are locked."
- Markup is a `button` with `role="switch"` and `aria-checked`; give it `ariaLabel` when no visible title sits beside it.
- `SegmentedSwitch` (several options) is separate: for picking one of many, use the dashed option chips.
