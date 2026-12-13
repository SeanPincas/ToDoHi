import { useLayoutEffect, useState, type RefObject } from "react";

/**
 * Scroll-list rule (context/ui-responsive-layout-rules.md, "Scroll Lists"):
 * when a list has more rows than fit, its height is cut so the last visible
 * row shows only half. That half row is the "there is more below" sign, on
 * every screen size: it is re-measured whenever the space around the list
 * changes (ResizeObserver), so phones, tablets and desktops all get it.
 *
 * Returns the height to give the list, or null when everything fits.
 *
 *   const listRef = useRef<HTMLUListElement>(null);
 *   const cut = useHalfRowCut(listRef, rows.length);
 *   <ul ref={listRef} style={cut ? { height: cut, maxHeight: cut } : undefined}>
 *
 * @param listRef   the scrolling list
 * @param rowCount  number of rows (re-measure when it changes)
 * @param rowSelector  which children are rows (default: direct children)
 * @param fill  true: always fill the space (the last row is cut wherever the
 *              space ends), so the gaps around the list stay exactly as set
 *              in CSS. false (default): cut at exactly half a row.
 */
export const useHalfRowCut = (
    listRef: RefObject<HTMLElement | null>,
    rowCount: number,
    rowSelector?: string,
    fill = false
): number | null => {
    const [height, setHeight] = useState<number | null>(null);

    useLayoutEffect(() => {
        const list = listRef.current;
        const box = list?.parentElement;
        if (!list || !box) return;

        const fit = () => {
            const rows = rowSelector
                ? Array.from(list.querySelectorAll<HTMLElement>(rowSelector))
                : (Array.from(list.children) as HTMLElement[]);
            const rowH = rows[0]?.getBoundingClientRect().height ?? 0;
            if (!rowH) return setHeight(null);

            // space the list may use: its box (inside its padding), minus
            // everything else in the box and every margin, the list's included
            const outer = (el: HTMLElement) => {
                const s = getComputedStyle(el);
                return el.getBoundingClientRect().height + (parseFloat(s.marginTop) || 0) + (parseFloat(s.marginBottom) || 0);
            };
            const boxStyle = getComputedStyle(box);
            const inner = box.clientHeight - (parseFloat(boxStyle.paddingTop) || 0) - (parseFloat(boxStyle.paddingBottom) || 0);
            // only things stacked above/below the list count, not things
            // beside it (e.g. the planner's dial next to its schedule list)
            const listRect = list.getBoundingClientRect();
            const stacked = (child: HTMLElement) => {
                const r = child.getBoundingClientRect();
                return r.right > listRect.left + 1 && r.left < listRect.right - 1;
            };
            const siblings = (Array.from(box.children) as HTMLElement[])
                .filter((child) => child !== list && stacked(child))
                .reduce((sum, child) => sum + outer(child), 0);
            const listStyle = getComputedStyle(list);
            const listMargins = (parseFloat(listStyle.marginTop) || 0) + (parseFloat(listStyle.marginBottom) || 0);
            const avail = inner - siblings - listMargins;

            if (rows.length * rowH <= avail) return setHeight(null);

            // If filling the space already cuts the last row somewhere between
            // a third and three quarters, just fill it: no empty gap at all.
            // Otherwise cut exactly at half a row.
            const fraction = avail / rowH - Math.floor(avail / rowH);
            if (fill || (fraction >= 0.3 && fraction <= 0.75)) return setHeight(Math.floor(avail));
            const whole = Math.max(1, Math.floor(avail / rowH - 0.5));
            setHeight(Math.round((whole + 0.5) * rowH));
        };

        fit();
        const observer = new ResizeObserver(fit);
        observer.observe(box);
        return () => observer.disconnect();
    }, [listRef, rowCount, rowSelector, fill]);

    return height;
};
