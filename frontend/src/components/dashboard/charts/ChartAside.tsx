// ============================================================================
// ChartAside: a slide's summary ("57 done / 4 missed") shown in the right of
// the card header, stacked, so the chart below gets the card's full height.
// WeeklyCharts provides the header slot; a slide wraps its summary in
// <ChartAside>. Without a slot (elsewhere) it renders in place.
// ============================================================================
import React, { createContext, useContext } from "react";
import { createPortal } from "react-dom";

export const ChartAsideSlot = createContext<HTMLElement | null>(null);

export const ChartAside: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const slot = useContext(ChartAsideSlot);
    const content = <div className="chart-aside">{children}</div>;
    return slot ? createPortal(content, slot) : content;
};
