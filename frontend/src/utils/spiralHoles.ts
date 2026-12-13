// ============================================================================
// spiralHoles.ts
// The punched holes down a spiral notebook page (.spiral-page::before,
// design-system/modals.css) repeat once per ruled line. A page whose height
// isn't a whole number of lines would show a half-cut last hole, and CSS
// can't round a height to whole lines. This watches every .spiral-page and
// sets --spiral-holes-h to the largest whole number of lines that fits, so
// only whole holes are drawn.
// ============================================================================

const observed = new WeakSet<Element>();
let resizeObserver: ResizeObserver | null = null;

const update = (page: HTMLElement) => {
    const holes = getComputedStyle(page, "::before");
    // background-size is "12px <rule>px": the rule, already resolved
    const rule = parseFloat(holes.backgroundSize.split(" ")[1] ?? "");
    const top = parseFloat(holes.top);
    if (!Number.isFinite(rule) || rule <= 0 || !Number.isFinite(top)) return;
    // room from the first hole to the page's bottom edge, minus a half line of margin
    const room = page.clientHeight - top - rule * 0.5;
    const rows = Math.max(0, Math.floor(room / rule + 0.001));
    page.style.setProperty("--spiral-holes-h", `${rows * rule}px`);
};

const watch = (root: ParentNode) => {
    root.querySelectorAll?.(".spiral-page").forEach((node) => {
        if (observed.has(node)) return;
        observed.add(node);
        resizeObserver?.observe(node);
        update(node as HTMLElement);
    });
};

export const initSpiralHoles = () => {
    if (typeof window === "undefined" || resizeObserver) return;
    resizeObserver = new ResizeObserver((entries) => {
        entries.forEach((entry) => update(entry.target as HTMLElement));
    });
    const mutations = new MutationObserver((records) => {
        records.forEach((record) =>
            record.addedNodes.forEach((node) => {
                if (!(node instanceof Element)) return;
                if (node.classList.contains("spiral-page")) watch(node.parentElement ?? document);
                else watch(node);
            })
        );
    });
    mutations.observe(document.body, { childList: true, subtree: true });
    watch(document);
};
