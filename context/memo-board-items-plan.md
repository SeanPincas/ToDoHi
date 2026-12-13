# Memo Board items: plan (decided, not built yet)

Status: **decided with the user, not built.** The Memo Board holds more than
sticky notes. Build after the B board rebuild (push pins + brass name plate)
and the Add Memo page (both described below).

## The five kinds of item

| kind | what it is | shape on the board | made in |
|---|---|---|---|
| `memo` | today's sticky note | square | the Add Memo spiral page (built) |
| `list` | a memo for a bullet list | the same paper, **taller than wide** (a long memo strip) | an Add List page: title + list rows (add / remove / reorder a row) |
| `image` | a picture pinned to the cork | the picture's own shape, pinned at the top | an Add Image page: upload, then fit / crop |
| `polaroid` | a photo in a white instant-photo frame, a handwritten caption under it | square photo, thick white bottom border; taped or pinned | an Add Polaroid page: upload, square crop, caption |
| `sticker` | a cut-out PNG, no paper | the PNG's own shape, with the **sticker effect** (white die-cut border + hairline + 1 px shadow, like `.sticker` in design-system/stickers.css) | an Add Sticker page: upload **PNG only** |

No built-in sticker shelf in v1 (uploads only;
the app's own sticker art could be offered later).

## Adding: the picker

**+ Add** on the board opens a flash card, "What do you want to pin?", with
five big choice tiles (a small drawing of each kind): Memo, List, Image,
Polaroid, Sticker. Picking one opens that kind's page. Image, Polaroid and Sticker show
how many uploads are left ("4 of 12 used"), and are disabled with a reason when the
limit is reached.

## Upload limits (server-enforced)

- Signed-in users: **12 uploaded pictures** in total (images + polaroids +
  stickers).
- Guests: **5**.
- Per file: about 3 MB.
- `image` / `polaroid`: JPG, PNG or WEBP. `sticker`: **PNG only**, checked on the server
  (mimetype and the PNG signature), not just in the browser.
- Deleting an item deletes its file; the guest clean-up job
  (`utils/guestAccounts.js` cleanupExpiredGuests) deletes guests' uploads.
- Reuse `backend/src/middleware/uploadMiddleware.js` (profile photos use it),
  saving to a per-user folder.

## Backend model

One collection (the memo model), not four:

- `kind`: `"memo" | "list" | "image" | "polaroid" | "sticker"`, default `"memo"` (all
  existing memos stay memos: no migration needed).
- `listItems`: `[{ text, done }]` (for `list`, up to 15 rows of 80 characters;
  `content` stays empty for lists). **Built Dec 2026** with `kind`.
- `imageUrl`: string (for `image` / `polaroid` / `sticker`).
- `caption`: string (for `polaroid`, written under the photo).
- `transform`: `{ rotation, scale, flipX }` (**built early, Dec 2026**). `scale` is
  relative to the board's normal card size (1 = normal, 0.6–1.8) instead of px
  width / height, so a resized item keeps its size relative to the board on every
  screen. `flipX` mirrors pictures only (image / polaroid / sticker).
- Title stays (optional for image / sticker, used for the alt text).
- Task ↔ memo linking (`itemLinks.js`) stays **memo only**.

## Editing on the board: "Edit" mode

The **Arrange / reorder button becomes "Edit"** (a general edit state). In
Edit mode every item can be:

- dragged (as today), brought forward / sent back (as today),
- **rotated** (a rotate handle above the item, snaps every 15°; Shift = free),
- **resized** (a corner handle; keeps the shape for image / polaroid / sticker; memo
  stays square; list keeps its long shape),
- Done saves positions, sizes and rotations in one go.

## Dashboard Memos card

Shows **memos and lists only** (no images, polaroids or stickers). A list shows its
first few rows as bullets.

## Look (design system)

- Board items follow the B board look: glossy 3D push pins, curled corners,
  a slight tilt; a footer line (category · date) on memo and list.
- **Memo** keeps the current B sheet (decided Dec 2026, after the "Memo: 5 looks"
  mockups on the Memo Board canvas).
- **List** uses mockup **M3 · Torn notebook page**: a torn zig-zag top edge, a
  red margin line, blue ruled lines (rows sit on the lines), a Caveat
  handwritten title, the glossy pin and the category · date footer. Taller
  than a memo; each row a bullet (or a tick box later).
- Pages: the spiral-page standard (like Add Task / Add Memo); the picker and
  confirms: flash cards; buttons: compact stitched `.btn`; fields:
  design-system `.field-*`.

## Suggested phases

1. B board rebuild (header with stitched buttons + Board style card;
   memos with glossy pins) and the Edit mode toolbar (drag / order only).
2. Backend: `kind`, `listItems`, `imageUrl`, `width`, `height`, `rotation`;
   upload route with the limits; delete removes files; guest clean-up.
3. ~~The picker flash card.~~ Done: the **Pin Option Modal** (Memo + List live,
   the rest stamped "Soon").
4. ~~List: Add / Edit List page, the long memo look, dashboard card bullets.~~
   Done: one spiral-page form (AddMemoModal) now does Add / Edit for both memo
   and list (the old EditMemoModal retired), the M3 torn page on the board,
   bullets in the zoomed view and on the dashboard card (first 3 rows).
   The guest sample "Books to read" is a list.
5. **Image done (Dec 2026):** `POST /api/memoboard/image` (multer →
   uploads/memo-images, JPG/PNG/WebP/GIF ≤ 8 MB, 12 per account / 5 per guest,
   file deleted with its memo and on guest clean-up), `imageUrl` + `imageAspect`
   on the memo; AddImageModal (choose/drop, shape Original/Square/4:3/3:4,
   drag + zoom crop done in the browser, long side ≤ 1600 px; Edit changes
   title + pin only); the white-bordered photo print on the board (Flip works);
   the big print in the view modal.
   **Polaroid done:** same page, square-locked, a Caption (≤ 40) on the white
   strip; instant-photo look on the board and big in the view modal.
   Image and Polaroid: Add Image page (upload, fit / crop) and Add Polaroid
   page (upload, square crop, caption); the pinned picture and the
   instant-photo looks.
6. ~~Sticker: Add Sticker page (PNG only), the sticker effect.~~ Done: same
   page, PNG only (backend checks too, always saved as PNG), checkerboard while
   framing; on the board a white die-cut edge + shadow, no visible pin (the pin
   element stays as the anchor); big in the view modal with its title on a tag.
7. ~~Edit mode: rotate + resize handles, saving size and rotation.~~ Done early:
   rotate knob (15° snaps, Shift = free) and corner resize knob around the pin,
   Reset and Flip (pictures only) in the edit bar, saved by Done with the layout.
   Picture kinds just need `kind` set for Flip to appear.
8. README section, guide entry ("What can I pin?").

## Name plate style (a user preference, part of phase 1)

The board's title ("<username>'s Memo Board") can be lettered in a style the
user picks, saved as `preference.namePlateStyle` and chosen in the Board style
card (and Settings → Appearance), with a live preview. Ten styles mocked up on
the "Memo Board: 5 looks" canvas: engraved brass plate, marker on a taped
paper strip, cut-out magazine letters, typewriter on a paper label, embossed
label-maker tape, chalk on a slate, wood-burned plank, glossy letter stickers,
embroidered patch, wooden letter tiles on a rack.
