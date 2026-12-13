// ============================================================================
// floatingScrollbars.ts
// Floating (overlay) scrollbars for the whole app.
//
// Native scrollbars are hidden in styles/scrollbar.css so they never take
// width from content. This module draws a stitched-ribbon scrollbar ON TOP of
// whichever scroll area the pointer is over or that is scrolling, then fades
// it out. The bars live in <body> with position: fixed, so they never change
// the layout of (or the React tree inside) the scroll area.
//
//   - Thickness comes from the area's --scrollbar-size (slimmer in dropdowns).
//   - An area can opt out with  --floating-scrollbar: none;  in its CSS.
//   - --floating-scrollbar-placement: outside;  puts the vertical bar just
//     past the area's right edge (leave room for it there) instead of over
//     the content; --floating-scrollbar-gap sets the gap to that edge.
//   - Thumbs can be dragged; the wheel, keyboard and touch scroll as normal.
// ============================================================================

type Axis = "y" | "x";

interface Bar {
    track: HTMLDivElement;
    thumb: HTMLDivElement;
}

interface Entry {
    el: Element;
    bars: Record<Axis, Bar>;
    hovered: boolean;
    dragging: boolean;
    hideTimer?: number;
    frame?: number;
}

const IDLE_MS = 1100;
const MIN_THUMB = 28;
const EDGE_GAP = 2;
const DEFAULT_SIZE = 11;

const entries = new Map<Element, Entry>();
let initialized = false;

const pageElement = () => document.scrollingElement ?? document.documentElement;

const isPage = (el: Element) =>
    el === pageElement() || el === document.documentElement || el === document.body;

const canScroll = (el: Element, axis: Axis): boolean => {
    if (isPage(el)) {
        const page = pageElement();
        return axis === "y"
            ? page.scrollHeight > page.clientHeight + 1
            : page.scrollWidth > page.clientWidth + 1;
    }

    const style = getComputedStyle(el);
    const overflow = axis === "y" ? style.overflowY : style.overflowX;
    if (overflow !== "auto" && overflow !== "scroll") return false;

    return axis === "y"
        ? el.scrollHeight > el.clientHeight + 1
        : el.scrollWidth > el.clientWidth + 1;
};

const optedOut = (el: Element) =>
    getComputedStyle(el).getPropertyValue("--floating-scrollbar").trim() === "none";

const isOwnBar = (target: EventTarget | null) =>
    target instanceof Element && !!target.closest(".floating-scrollbar");

/** Innermost scroll area under `start`, or the page if it scrolls. */
const findScrollable = (start: EventTarget | null): Element | null => {
    let el = start instanceof Element ? start : null;

    while (el && !isPage(el)) {
        if ((canScroll(el, "y") || canScroll(el, "x")) && !optedOut(el)) return el;
        el = el.parentElement;
    }

    const page = pageElement();
    return canScroll(page, "y") || canScroll(page, "x") ? page : null;
};

const getRect = (el: Element) =>
    isPage(el)
        ? { top: 0, left: 0, right: window.innerWidth, bottom: window.innerHeight, width: window.innerWidth, height: window.innerHeight }
        : el.getBoundingClientRect();

/** "outside": the vertical bar sits just past the area's right edge. */
const isOutside = (el: Element) =>
    !isPage(el) &&
    getComputedStyle(el).getPropertyValue("--floating-scrollbar-placement").trim() === "outside";

/** Gap between the area's edge and an outside bar (--floating-scrollbar-gap). */
const getOutsideGap = (el: Element) => {
    const gap = parseFloat(getComputedStyle(el).getPropertyValue("--floating-scrollbar-gap"));
    return Number.isFinite(gap) && gap >= 0 ? gap : EDGE_GAP;
};

const getSize = (el: Element) => {
    const source = isPage(el) ? document.body : el;
    const size = parseFloat(getComputedStyle(source).getPropertyValue("--scrollbar-size"));
    return Number.isFinite(size) && size > 0 ? size : DEFAULT_SIZE;
};

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------

const update = (entry: Entry) => {
    const { el } = entry;
    const scroller = isPage(el) ? pageElement() : el;
    const rect = getRect(el);
    const size = getSize(el);
    const showY = canScroll(el, "y");
    const showX = canScroll(el, "x");

    // Leather colour follows the area (a swatch may override it locally).
    // (--scrollbar-leather overrides it, e.g. on the landing page)
    const style = getComputedStyle(isPage(el) ? document.body : el);
    const cover = (style.getPropertyValue("--scrollbar-leather") || style.getPropertyValue("--leather-cover-base")).trim();

    (["y", "x"] as Axis[]).forEach((axis) => {
        const { track, thumb } = entry.bars[axis];
        const visible = axis === "y" ? showY : showX;
        track.hidden = !visible;
        if (!visible) return;

        if (cover) track.style.setProperty("--leather-cover-base", cover);

        if (axis === "y") {
            const length = rect.height - EDGE_GAP * 2 - (showX ? size : 0);
            const view = scroller.clientHeight;
            const total = scroller.scrollHeight;
            const thumbLength = Math.max(MIN_THUMB, (length * view) / total);
            const range = Math.max(1, total - view);
            const offset = ((length - thumbLength) * scroller.scrollTop) / range;

            Object.assign(track.style, {
                left: `${isOutside(el) ? rect.right + getOutsideGap(el) : rect.right - size - EDGE_GAP}px`,
                top: `${rect.top + EDGE_GAP}px`,
                width: `${size}px`,
                height: `${length}px`,
            });
            Object.assign(thumb.style, { top: `${offset}px`, height: `${thumbLength}px` });
        } else {
            const length = rect.width - EDGE_GAP * 2 - (showY ? size : 0);
            const view = scroller.clientWidth;
            const total = scroller.scrollWidth;
            const thumbLength = Math.max(MIN_THUMB, (length * view) / total);
            const range = Math.max(1, total - view);
            const offset = ((length - thumbLength) * scroller.scrollLeft) / range;

            Object.assign(track.style, {
                left: `${rect.left + EDGE_GAP}px`,
                top: `${rect.bottom - size - EDGE_GAP}px`,
                width: `${length}px`,
                height: `${size}px`,
            });
            Object.assign(thumb.style, { left: `${offset}px`, width: `${thumbLength}px` });
        }
    });
};

const scheduleUpdate = (entry: Entry) => {
    if (entry.frame) return;
    entry.frame = requestAnimationFrame(() => {
        entry.frame = undefined;
        update(entry);
    });
};

const removeEntry = (entry: Entry) => {
    Object.values(entry.bars).forEach((bar) => bar.track.remove());
    if (entry.frame) cancelAnimationFrame(entry.frame);
    window.clearTimeout(entry.hideTimer);
    entries.delete(entry.el);
};

const setVisible = (entry: Entry, visible: boolean) => {
    Object.values(entry.bars).forEach((bar) => bar.track.classList.toggle("is-visible", visible));
};

const show = (entry: Entry) => {
    update(entry);
    setVisible(entry, true);
    window.clearTimeout(entry.hideTimer);
    entry.hideTimer = window.setTimeout(() => hideIfIdle(entry), IDLE_MS);
};

const hideIfIdle = (entry: Entry) => {
    if (entry.hovered || entry.dragging) return;
    setVisible(entry, false);
    // Forget areas that have left the page (closed modals, unmounted lists).
    if (!entry.el.isConnected) removeEntry(entry);
};

// ---------------------------------------------------------------------------
// Bars + dragging
// ---------------------------------------------------------------------------

// Scroll areas inside a modal (or a pop-up menu) get bars above the modal;
// every other bar sits under modals, so an open modal covers the page's bars.
const LAYER_SELECTOR = '[role="dialog"], [aria-modal="true"], .field-menu, .dropdown-menu, .todo-dropdown-menu, [class*="modal-overlay"], [class*="-overlay"]';

const makeBar = (entry: Entry, axis: Axis): Bar => {
    const track = document.createElement("div");
    const inLayer = !isPage(entry.el) && Boolean((entry.el as Element).closest(LAYER_SELECTOR));
    track.className = `floating-scrollbar floating-scrollbar-${axis}${inLayer ? " is-layer" : ""}`;
    track.setAttribute("aria-hidden", "true");
    track.hidden = true;

    const thumb = document.createElement("div");
    thumb.className = "floating-scrollbar-thumb";
    track.appendChild(thumb);

    thumb.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        event.stopPropagation();
        thumb.setPointerCapture(event.pointerId);

        const scroller = isPage(entry.el) ? pageElement() : entry.el;
        const start = axis === "y" ? event.clientY : event.clientX;
        const startScroll = axis === "y" ? scroller.scrollTop : scroller.scrollLeft;
        const trackLength = axis === "y" ? track.clientHeight : track.clientWidth;
        const thumbLength = axis === "y" ? thumb.offsetHeight : thumb.offsetWidth;
        const range =
            axis === "y"
                ? scroller.scrollHeight - scroller.clientHeight
                : scroller.scrollWidth - scroller.clientWidth;
        const ratio = range / Math.max(1, trackLength - thumbLength);

        entry.dragging = true;
        track.classList.add("is-dragging");

        const onMove = (move: PointerEvent) => {
            const delta = (axis === "y" ? move.clientY : move.clientX) - start;
            // "instant": a page with smooth scrolling (the landing page's nav)
            // would otherwise animate every step, and the page would lag
            // behind the dragged ribbon
            const to = startScroll + delta * ratio;
            if (axis === "y") scroller.scrollTo({ top: to, behavior: "instant" });
            else scroller.scrollTo({ left: to, behavior: "instant" });
        };

        const onUp = () => {
            entry.dragging = false;
            track.classList.remove("is-dragging");
            thumb.removeEventListener("pointermove", onMove);
            thumb.removeEventListener("pointerup", onUp);
            thumb.removeEventListener("pointercancel", onUp);
            show(entry);
        };

        thumb.addEventListener("pointermove", onMove);
        thumb.addEventListener("pointerup", onUp);
        thumb.addEventListener("pointercancel", onUp);
    });

    // Keep the bar up while the pointer rests on it.
    track.addEventListener("pointerenter", () => {
        entry.hovered = true;
        show(entry);
    });
    track.addEventListener("pointerleave", () => {
        entry.hovered = false;
        show(entry);
    });

    document.body.appendChild(track);
    return { track, thumb };
};

const getEntry = (el: Element): Entry => {
    const existing = entries.get(el);
    if (existing) return existing;

    const entry = { el, hovered: false, dragging: false } as Entry;
    entry.bars = { y: makeBar(entry, "y"), x: makeBar(entry, "x") };
    entries.set(el, entry);
    return entry;
};

// ---------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------

let hoveredEntry: Entry | null = null;

const onScroll = (event: Event) => {
    const target = event.target === document ? pageElement() : event.target;
    if (!(target instanceof Element) || optedOut(target)) return;
    if (!canScroll(target, "y") && !canScroll(target, "x")) return;

    const entry = getEntry(target);
    setVisible(entry, true);
    scheduleUpdate(entry);
    window.clearTimeout(entry.hideTimer);
    entry.hideTimer = window.setTimeout(() => hideIfIdle(entry), IDLE_MS);
};

const onPointerOver = (event: PointerEvent) => {
    if (event.pointerType === "touch" || isOwnBar(event.target)) return;

    const el = findScrollable(event.target);
    const entry = el ? getEntry(el) : null;
    if (entry === hoveredEntry) {
        // Back from the bar itself into the same area: keep it up.
        if (entry && !entry.hovered) {
            entry.hovered = true;
            show(entry);
        }
        return;
    }

    if (hoveredEntry) {
        hoveredEntry.hovered = false;
        show(hoveredEntry); // fades after the idle delay
    }

    hoveredEntry = entry;
    if (entry) {
        entry.hovered = true;
        show(entry);
    }
};

const onLeaveWindow = (event: PointerEvent) => {
    if (event.relatedTarget || !hoveredEntry) return;
    hoveredEntry.hovered = false;
    show(hoveredEntry);
    hoveredEntry = null;
};

const onResize = () => {
    entries.forEach((entry) => {
        if (entry.bars.y.track.classList.contains("is-visible")) scheduleUpdate(entry);
    });
};

/** Call once at startup (main.tsx). Safe to call again. */
export const initFloatingScrollbars = () => {
    if (initialized || typeof document === "undefined") return;
    initialized = true;

    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    document.addEventListener("pointerover", onPointerOver, { passive: true });
    document.documentElement.addEventListener("pointerout", onLeaveWindow, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
};
