// ------------------------------ TOOLTIPS ------------------------------
// The project tooltip (styles/design-system/tooltip.css). Any element with
// data-tooltip="…" gets one; data-tooltip-side picks the side (default top).
// One shared slip lives in <body>, so no overflow:hidden panel can clip it.
// Hover shows it after a short delay; keyboard focus shows it at once.

type Side = "top" | "bottom" | "left" | "right";

const SHOW_DELAY_MS = 350;
const GAP = 8; // px between the element and the slip
const MARGIN = 6; // px kept clear of the screen edge

let tip: HTMLDivElement | null = null;
let current: HTMLElement | null = null;
let timer: number | null = null;

const OPPOSITE: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };

function ensureTip() {
    if (tip) return tip;
    tip = document.createElement("div");
    tip.className = "tooltip";
    tip.setAttribute("role", "tooltip");
    tip.id = "todohi-tooltip";
    document.body.appendChild(tip);
    return tip;
}

function place(el: HTMLElement, preferred: Side) {
    const t = ensureTip();
    const r = el.getBoundingClientRect();
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const at = (side: Side) => {
        switch (side) {
            case "right": return { x: r.right + GAP, y: r.top + r.height / 2 - h / 2 };
            case "left": return { x: r.left - GAP - w, y: r.top + r.height / 2 - h / 2 };
            case "bottom": return { x: r.left + r.width / 2 - w / 2, y: r.bottom + GAP };
            default: return { x: r.left + r.width / 2 - w / 2, y: r.top - GAP - h };
        }
    };
    const fits = ({ x, y }: { x: number; y: number }) =>
        x >= MARGIN && y >= MARGIN && x + w <= vw - MARGIN && y + h <= vh - MARGIN;

    let side = preferred;
    let pos = at(side);
    if (!fits(pos)) {
        const flipped = at(OPPOSITE[side]);
        if (fits(flipped)) {
            side = OPPOSITE[side];
            pos = flipped;
        }
    }
    // keep it on screen even if neither side fits fully
    pos.x = Math.min(Math.max(pos.x, MARGIN), vw - w - MARGIN);
    pos.y = Math.min(Math.max(pos.y, MARGIN), vh - h - MARGIN);

    t.dataset.side = side;
    t.style.left = `${Math.round(pos.x)}px`;
    t.style.top = `${Math.round(pos.y)}px`;
}

function show(el: HTMLElement) {
    const text = el.dataset.tooltip;
    if (!text) return;
    const t = ensureTip();
    current = el;
    // several lines: the first is a heading, centred over the rest
    const [head, ...rest] = text.split("\n");
    t.textContent = "";
    if (rest.length) {
        const h = document.createElement("span");
        h.className = "tooltip-head";
        h.textContent = head;
        t.append(h, rest.join("\n"));
    } else {
        t.textContent = text;
    }
    t.classList.remove("is-visible");
    place(el, (el.dataset.tooltipSide as Side) || "top");
    el.setAttribute("aria-describedby", t.id);
    requestAnimationFrame(() => t.classList.add("is-visible"));
}

function hide() {
    if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
    }
    if (current) current.removeAttribute("aria-describedby");
    current = null;
    tip?.classList.remove("is-visible");
}

const target = (e: Event) =>
    (e.target instanceof Element ? e.target.closest<HTMLElement>("[data-tooltip]") : null);

/** Starts the project tooltip for every [data-tooltip] element, now and later. */
export function initTooltips() {
    if (typeof window === "undefined") return;

    document.addEventListener("pointerover", (e) => {
        if ((e as PointerEvent).pointerType === "touch") return;
        const el = target(e);
        if (!el || el === current) return;
        hide();
        timer = window.setTimeout(() => show(el), SHOW_DELAY_MS);
    }, true);

    document.addEventListener("pointerout", (e) => {
        const el = target(e);
        if (!el) return;
        const to = (e as PointerEvent).relatedTarget;
        if (to instanceof Node && el.contains(to)) return;
        hide();
    }, true);

    document.addEventListener("focusin", (e) => {
        const el = target(e);
        if (el && (el as HTMLElement).matches(":focus-visible")) {
            hide();
            show(el);
        }
    });
    document.addEventListener("focusout", hide);
    document.addEventListener("pointerdown", hide, true);
    document.addEventListener("scroll", hide, true);
    window.addEventListener("resize", hide);
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") hide();
    });
}
