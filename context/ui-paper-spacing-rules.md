# UI Paper Spacing Rules

## Project
ToDoHi

## Purpose
This document is the standard for vertical spacing on lined paper: how text, field inputs and buttons line up with the ruled lines. Every form, modal, card or page that sits on notebook paper must follow it, so the whole app reads like one neatly written notebook on every screen size.

Read this before building or changing any UI that sits on ruled paper.

## Status
- Standard since: 2026-12-02
- First applied to: the cover page (sign in / register), `pages/CoverPage.tsx`, `components/cover/*`
- Source of truth in code: `frontend/src/styles/design-system/` (`rule.css`, `typography.css`, `fields.css`, `buttons.css`)

## The Unit: One Row
- Everything on lined paper is measured in **rows**. One row = `--rule`, the distance between two ruled lines.
- `--rule` is 40px (44px on touch screens). A box may scale it to fit the screen (see Responsive Behavior).
- Heights, paddings and gaps are whole rows: `0`, `1`, `2` rows. Never a stray `10px` between items: it knocks every line below out of step.

## Rule 1: Text Sits Centred In One Row
```
───────── ruled line ─────────
         Text, centred
───────── ruled line ─────────
```
- Every text class has `line-height: var(--rule)`: titles, subtitles, labels, links, messages.
- Text never sits on top of a line and is never nudged up or down.
- Text that wraps moves down exactly one row per line.
- Subtitles stay on one row when they fit; they wrap only when the width is too narrow (`.type-balance`), into even lines.

## Rule 2: Controls Take a Two-Row Slot, Centred On a Line
Field inputs and buttons use **two rows of space** and sit **centred on the ruled line between those two rows**. They do not fill the whole slot: free space stays above and below.
```
───────── ruled line ─────────
         Label, centred
───────── ruled line ─────────   ┐
         free space (gap)        │
   ┌────────────────────────┐    │
   │  field input / button  │  ← centred ON this line
   └────────────────────────┘    │  two-row slot
         free space (gap)        │
───────── ruled line ─────────   ┘
         Next text, centred
───────── ruled line ─────────
```
- Gap above and below = `--control-gap-ratio` × one row. Standard: **0.25** (a quarter row).
- Control height = 2 rows − 2 gaps = 1.5 rows (60px at a 40px rule).
- In the layout the control takes exactly 2 rows (height + both gaps), so everything below stays on the lines.
- No extra spacer row is needed before or after a control: its own gaps keep it from hugging text.

### Exception: Index Cards

Index cards (`styles/design-system/cards.css`) are pasted on the page, not written on it. They are not bound to the paper's rows:

- The card's own head height and blue lines are fixed (`--index-card-head: 44px`, `--index-card-rule: 24px`), not derived from `--rule`.
- Buttons and fields inside a card skip the 2-row slot: fixed `--index-card-control-h` (38px, the one button height), no row margins, placed by the card's own layout.

### Exception: Stickers

Stickers (`styles/design-system/stickers.css`) are pasted on top of the page. A placed sticker (`.sticker.sticker--placed`) is not bound by rows, padding, margins or gaps:

- It takes no space in the layout and pushes nothing.
- It floats above the content (`--sticker-z`) and may overflow its container on any side.
- Position and size it freely with `--sticker-x`, `--sticker-y`, `--sticker-w`, `--sticker-h`; `--sticker-fit` keeps its shape (`contain`) or stretches it (`100% 100%`).
- Its parent needs `position: relative` and `overflow: visible`.

## Row Budget Per Element
| Element | Rows | Notes |
|---|---:|---|
| Page/card top and bottom padding | 1 each | `padding-block: var(--rule)` |
| Title (`.type-display`) | 1 | Big, but fits inside its row |
| Subtitle / note / link line (`.type-note`) | 1 per line | |
| Field label (`.field-label`) | 1 | Same size as a note |
| Field input (`.field-control`) | 2 | Centred on the line between them |
| Button (`.btn`) | 2 | Same slot as a field |
| Tall button (`.btn--tall`) | 3 | Hero action only |
| Icon button (`.btn--icon`) | 2 | Square: width = height |
| Toggle (`.field-toggle`) | 1 | Small; centred in its row, next to a one-row label |
| Multi-line text (`.field-control--multiline`) | N | `--field-rows`; typed lines sit on the paper lines, no gaps |
| Inline message (`.field-message`) | 1 per line | |
| Empty spacer (`.rule-gap`) | 1 | Only when a section break is wanted |

Example, sign in: padding 1 + title 1 + subtitle 1 + email (label 1 + field 2) + password (label 1 + field 2) + button 2 + footer 1 + legal 1 + padding 1 = **14 rows**.

## Tokens
| Token | File | Meaning |
|---|---|---|
| `--rule` | `rule.css` | One row (line spacing) |
| `--rule-base` | `rule.css` | Full-size row (40px / 44px touch); cap for scaled boxes |
| `--control-gap-ratio` | `rule.css` | Free space above/below a control, as a fraction of a row |
| `--rule-inset` / `--rule-control` | `rule.css` | Inner sizes for small parts inside a control (icons, adornments) |
| `--type-display` / `--type-note` / `--type-body` | `typography.css` | Text sizes derived from the row: title fills the row, notes and labels 0.5 row, typed text 0.52 row |

To change spacing app-wide, change these tokens only. Never patch spacing in a component.

## Responsive Behavior
- The row may scale, the rules do not: a box that must fit the screen sets its own `--rule` and adds `.rule-scope`, and every size derived from the row (text, controls, gaps) is recomputed inside it.
- The cover page does this: the card's row is `round(clamp(min, available height / row budget, --rule-base))`, so the whole notebook fits phone, tablet and desktop screens without scrolling.
- Round the row to whole pixels so lines stay crisp.
- Row budgets must count the worst case (longest form, wrapped lines on phones).
- Messages (errors, success notes) replace the subtitle instead of adding a row, so a form never grows when a message appears.

## Frame Around the Paper
- The table gap and leather frame come from `design-system/layout.css` (`--table-gap`, `--book-frame-pad`, `--book-inner-pad`). See "Book Frame Spacing" in `context/ui-responsive-layout-rules.md`.

## Look of Controls (for reference)
- Field inputs: **Fountain Pen**: blue-black ink outline from an angled nib (thick sides, hairline top/bottom) on a flat paper fill. Drawn by `utils/inkOutlines.ts`; a CSS nib border is the fallback.
- Buttons: **Leather Tab**: leather grain, cream stitch, padded bevel. Primary follows the user's cover colour.

## Buttons: Geometry and Alignment

See `context/ui-button-standards.md` → "Button Geometry": equal padding (`--btn-pad`) on all four sides, stitch at an even inset, no offsets; only text labels (in a `<span>`) take the Kalam nudge.

## Button Colour Roles

Full standard: `context/ui-button-standards.md` (also summarised in `frontend/src/styles/design-system/README.md`): green adds/confirms, red loses data, cover colour is the main way forward (and a mode that's on), tan is a page tool, teal is look-only, ghost/link steps back. One green or cover-colour button per area.

## Text Fields: First Letter Capital

The first letter typed in any title or description field is always a capital. Use `capitalizeFirst()` from `frontend/src/utils/textCase.ts` in the field's `onChange`, and add `autoCapitalize="sentences"` so phone keyboards start with a capital too. Only the first character changes; the rest is kept as typed.

## Field and Preview Titles: Strong Ink

Every title over a field input or a read-only preview field is written in **strong ink**, never a passive grey:

- colour `--label-ink` (the fountain-pen blue, `--ink-pen`), weight `--label-weight` (700)
- inputs use `.field-label`; read-only preview fields use `.field-title` (both in `design-system/fields.css`)
- this covers form labels (Title, Category, Start, Plan Color), filter section titles (Category, Colour), column titles (Plan Presets, Today's Plans) and preview field titles (Created, Due, Notes)
- grey (`--text-muted`) is only for hints, placeholders, empty values ("—", "No notes") and secondary meta (times, counts)
- every title of a preview field (read-only details in a preview modal) ends in a spaced colon: `Notes :`, `Status :`, `Created :` (a no-break space, then the colon). `.field-title` adds it (`::after`), so never type the colon into the text

## Pale Task Colours

A task colour too pale to read as a line or text (white, cream, light pastels: luminance over ~0.62) is never used for lines or text. Use `isPaleColor()` from `frontend/src/utils/colorInk.ts`: pale colours fall back to the pen ink for lines, borders and icons, and keep the real colour only for fills, tapes and swatches.

## Do
- Count rows before building: write down the row budget of the form.
- Use the design-system classes: `.type-*`, `.field-*`, `.btn`.
- Keep every text line centred in its own row.
- Let controls own their two-row slot.

## Do Not
- Do not add pixel margins/gaps between rows (`gap: 10px`, `margin-top: 6px`).
- Do not nudge text up or down to make room for a control.
- Do not make a control fill its whole slot or sit inside a single row.
- Do not put a spacer row next to a control "for breathing room": the slot already has it.
- Do not hard-code control heights in components.

## Checklist for a New Ruled Form
1. Write the row budget (table above).
2. Container: `.ruled-paper` with one row of padding top and bottom.
3. Text: `.type-display`, `.type-note`, `.field-label` (one row each).
4. Fields: `.field` > `.field-label` + `.field-control` (3 rows per field).
5. Actions: `.btn` (2 rows each).
6. If it must fit a screen height: set `--rule` on the box and add `.rule-scope`.
7. Verify (below) on mobile, tablet and desktop.

## Verification
Paste in the browser console on the page (replace `.cover-card` with your container). Both numbers must be `0`.
```js
(() => {
  const box = document.querySelector('.cover-card');
  const R = parseFloat(getComputedStyle(box.querySelector('.type-note, .field-label')).lineHeight);
  const top = box.getBoundingClientRect().top + parseFloat(getComputedStyle(box).borderTopWidth);
  const off = (y) => Math.abs((y - top) / R - Math.round((y - top) / R)) * R;
  let text = 0, controls = 0;
  box.querySelectorAll('.field-label, .type-note').forEach((e) => {
    const r = e.getBoundingClientRect(); text = Math.max(text, off(r.top), off(r.bottom));
  });
  box.querySelectorAll('.field-control, .btn:not(.btn--link)').forEach((e) => {
    const r = e.getBoundingClientRect(); controls = Math.max(controls, off((r.top + r.bottom) / 2));
  });
  return { rowPx: R, textOffLinePx: +text.toFixed(2), controlCentreOffLinePx: +controls.toFixed(2) };
})();
```
