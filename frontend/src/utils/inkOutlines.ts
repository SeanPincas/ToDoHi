// ---------------------------- INK OUTLINES ----------------------------
// Fountain-pen outlines for the design-system fields (styles/design-system/
// fields.css). Each field box and toggle gets an SVG ring drawn the way an
// angled nib draws: thick on down-strokes, a hairline across, with a very
// slight hand waver and ink bleed. Pure CSS can't vary a stroke's width
// along its path, hence this small script.
//
// Without it (or before it runs) the CSS nib border shows instead, so the
// fields never look broken. Menus and sheets keep the CSS border: they
// scroll, and an overlay would scroll away with their content.

const SELECTOR = ".field-control, .field-toggle";
const SVG_NS = "http://www.w3.org/2000/svg";
const FILTER_ID = "todohi-ink-bleed";

const NIB_ANGLE = -0.6; // radians: the nib's slant
const HAIRLINE = 0.8; // px: thinnest stroke
const SWELL = 1.7; // px added on full down-strokes
const WAVER = 0.2; // px: hand waver
const STEP = 5; // px between path points

type Pt = { x: number; y: number; nx: number; ny: number };

let seedCounter = 1;
const seeds = new WeakMap<Element, number>();

function seeded(seed: number) {
    let s = seed;
    return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

/** Points around a rounded rectangle, with outward normals. */
function roundRectPoints(w: number, h: number, radius: number): Pt[] {
    const r = Math.max(0, Math.min(radius, w / 2, h / 2));
    const pts: Pt[] = [];
    const line = (x1: number, y1: number, x2: number, y2: number, nx: number, ny: number) => {
        const n = Math.max(1, Math.round(Math.hypot(x2 - x1, y2 - y1) / STEP));
        for (let i = 0; i < n; i++) pts.push({ x: x1 + ((x2 - x1) * i) / n, y: y1 + ((y2 - y1) * i) / n, nx, ny });
    };
    const arc = (cx: number, cy: number, from: number) => {
        const n = Math.max(2, Math.round(((Math.PI / 2) * r) / STEP));
        for (let i = 0; i < n; i++) {
            const a = from + ((Math.PI / 2) * i) / n;
            pts.push({ x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) });
        }
    };
    line(r, 0, w - r, 0, 0, -1);
    arc(w - r, r, -Math.PI / 2);
    line(w, r, w, h - r, 1, 0);
    arc(w - r, h - r, 0);
    line(w - r, h, r, h, 0, 1);
    arc(r, h - r, Math.PI / 2);
    line(0, h - r, 0, r, -1, 0);
    arc(r, r, Math.PI);
    return pts;
}

/** Closed smooth path through the points. */
function closedPath(pts: { x: number; y: number }[]): string {
    const n = pts.length;
    const f = (v: number) => v.toFixed(1);
    const mid = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const m0 = mid(pts[0], pts[1]);
    let d = `M${f(m0.x)},${f(m0.y)}`;
    for (let i = 1; i <= n; i++) {
        const a = pts[i % n];
        const m = mid(a, pts[(i + 1) % n]);
        d += ` Q${f(a.x)},${f(a.y)} ${f(m.x)},${f(m.y)}`;
    }
    return d + " Z";
}

/** The nib ring: an outer and inner edge, filled even-odd. */
function nibRing(w: number, h: number, radius: number, rand: () => number): string {
    // keep the thickest stroke inside the box so nothing gets clipped
    const inset = (HAIRLINE + SWELL) / 2;
    const base = roundRectPoints(w - 2 * inset, h - 2 * inset, radius - inset).map((p) => ({ ...p, x: p.x + inset, y: p.y + inset }));
    const a = rand() * 6.28;
    const b = rand() * 6.28;
    const n = base.length;
    const pts = base.map((p, i) => {
        const t = i / n;
        const off = WAVER * (Math.sin(6.28 * 2 * t + a) + 0.6 * Math.sin(6.28 * 5 * t + b));
        return { ...p, x: p.x + p.nx * off, y: p.y + p.ny * off };
    });
    const outer: { x: number; y: number }[] = [];
    const inner: { x: number; y: number }[] = [];
    for (let i = 0; i < n; i++) {
        const p = pts[i];
        const next = pts[(i + 1) % n];
        const prev = pts[(i - 1 + n) % n];
        const angle = Math.atan2(next.y - prev.y, next.x - prev.x);
        const t = HAIRLINE + SWELL * Math.abs(Math.sin(angle - NIB_ANGLE)) * (0.9 + rand() * 0.2);
        outer.push({ x: p.x + (p.nx * t) / 2, y: p.y + (p.ny * t) / 2 });
        inner.push({ x: p.x - (p.nx * t) / 2, y: p.y - (p.ny * t) / 2 });
    }
    return `${closedPath(outer)} ${closedPath(inner.reverse())}`;
}

function draw(el: HTMLElement) {
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    if (!w || !h) return;

    let svg = el.querySelector<SVGSVGElement>(":scope > svg.ink-outline");
    if (!svg) {
        svg = document.createElementNS(SVG_NS, "svg");
        svg.classList.add("ink-outline");
        svg.setAttribute("aria-hidden", "true");
        svg.appendChild(document.createElementNS(SVG_NS, "path"));
        el.appendChild(svg);
        el.classList.add("is-inked");
    }
    if (!seeds.has(el)) seeds.set(el, (seedCounter++ * 977) % 2147483647);

    // radius as drawn by CSS (999px pills clamp to half the height)
    const radius = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0;
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    const path = svg.firstElementChild as SVGPathElement;
    path.setAttribute("d", nibRing(w, h, radius, seeded(seeds.get(el)!)));
    path.setAttribute("fill", "currentColor");
    path.setAttribute("fill-rule", "evenodd");
    path.setAttribute("filter", `url(#${FILTER_ID})`);
}

function injectFilter() {
    if (document.getElementById(FILTER_ID)) return;
    const holder = document.createElementNS(SVG_NS, "svg");
    holder.setAttribute("aria-hidden", "true");
    holder.setAttribute("width", "0");
    holder.setAttribute("height", "0");
    holder.style.position = "absolute";
    holder.innerHTML = `<defs><filter id="${FILTER_ID}" x="-5%" y="-20%" width="110%" height="140%">
        <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="1" seed="2" result="n"/>
        <feDisplacementMap in="SourceGraphic" in2="n" scale="1.2" result="d"/>
        <feGaussianBlur in="d" stdDeviation="0.3" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="d"/></feMerge>
    </filter></defs>`;
    document.body.appendChild(holder);
}

/** Starts drawing ink outlines on every design-system field, now and later. */
export function initInkOutlines() {
    if (typeof window === "undefined" || typeof ResizeObserver === "undefined") return;

    const start = () => {
        injectFilter();
        const resize = new ResizeObserver((entries) => entries.forEach((e) => draw(e.target as HTMLElement)));
        const watched = new WeakSet<Element>();
        const watch = (root: ParentNode) => {
            root.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
                if (watched.has(el)) return;
                watched.add(el);
                resize.observe(el);
            });
        };
        watch(document);
        new MutationObserver((records) => {
            for (const r of records) {
                r.addedNodes.forEach((node) => {
                    if (!(node instanceof HTMLElement)) return;
                    if (node.matches(SELECTOR)) watch(node.parentElement ?? node);
                    else watch(node);
                });
            }
        }).observe(document.body, { childList: true, subtree: true });
    };

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
    else start();
}
