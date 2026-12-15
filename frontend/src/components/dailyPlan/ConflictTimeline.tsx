// ============================================================================
// ConflictTimeline.tsx: the clash picture, shared by Add Plan's clash screen
// (PlanEditor) and Todo-kun's clash card. One row per plan, the new plan on
// top; ghost (dashed) parts are time a plan loses with that choice; red bands
// mark where the asked time overlaps. Times follow the user's Time Format.
// ============================================================================


import { formatMinutes as showTime, formatRangeMinutes } from "../../utils/timeFormat";
import "./PlanEditor.css"; // the plan-conflict-* styles

/** what the server sends for one clash choice (see assistant/tools.js clashTimeline) */
export interface TimelineData {
    lo: number;
    hi: number;
    bands: [number, number][];
    rows: TimelineRow[];
}

export type Seg = { s: number; e: number; ghost?: boolean };
export interface TimelineRow {
    key: string;
    name: string;
    /** "new": the plan being added (green); "old": a plan already there (blue) */
    role: "new" | "old";
    /** the plan's own colour, a dot in its bar */
    dot: string;
    segs: Seg[];
    removed?: boolean;
}

/**
 * The conflict picture: one row per plan, the new plan on top, red lines where
 * the overlap starts and ends. Ghost parts (dashed, faded) are time a plan
 * loses with that choice.
 */
export default function ConflictTimeline({ rows, lo, hi, bands, axis = false, names = false }: {
    rows: TimelineRow[];
    lo: number;
    hi: number;
    bands: (readonly [number, number])[];
    axis?: boolean;
    /** plan names in a narrow column on the left (bars then show only times) */
    names?: boolean;
}) {
    const at = (m: number) => `${((m - lo) / (hi - lo)) * 100}%`;
    const cuts = [...new Set(bands.flat())];
    const ticks: number[] = [];
    const step = hi - lo > 360 ? 180 : hi - lo > 180 ? 120 : 60;
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
    const picture = (
        <span className="plan-conflict-timeline">
            <span className="plan-conflict-rows">
                {rows.map((row) => (
                    <span key={row.key} className="plan-conflict-row">
                        {row.segs.map((seg, i) => {
                            const label = `${row.name} ${showTime(seg.s)}–${showTime(seg.e)}`;
                            return (
                                <span
                                    key={i}
                                    className={`plan-conflict-bar plan-conflict-bar--${row.role}${seg.ghost ? " is-ghost" : ""}`}
                                    style={{ left: at(seg.s), width: `calc(${at(seg.e)} - ${at(seg.s)})` }}
                                    data-tooltip={seg.ghost ? `${label}: ${row.removed ? "removed" : "given up"}` : label}
                                >
                                    {!seg.ghost && (
                                        <>
                                            {!names && <i className="plan-conflict-bar-dot" style={{ background: row.dot }} aria-hidden="true" />}
                                            {/* with names: the short time, only where the bar has room for it */}
                                            {(!names || (seg.e - seg.s) / (hi - lo) >= 0.3) && (
                                                <span className="plan-conflict-bar-text">{names ? formatRangeMinutes(seg.s, seg.e) : label}</span>
                                            )}
                                        </>
                                    )}
                                </span>
                            );
                        })}
                    </span>
                ))}
                {bands.map(([bs, be]) => (
                    <span key={`${bs}-${be}`} className="plan-conflict-band" style={{ left: at(bs), width: `calc(${at(be)} - ${at(bs)})` }} aria-hidden="true" />
                ))}
                {cuts.map((c) => (
                    <span key={c} className="plan-conflict-cut" style={{ left: at(c) }} aria-hidden="true" />
                ))}
            </span>
            {axis && (
                <span className="plan-conflict-axis" aria-hidden="true">
                    {ticks.map((t) => (
                        <span key={t} style={{ left: at(t) }}>{showTime(t)}</span>
                    ))}
                </span>
            )}
        </span>
    );
    if (!names) return picture;
    return (
        <span className="plan-conflict-named">
            <span className="plan-conflict-names" aria-hidden="true">
                {rows.map((row) => (
                    <span key={row.key} className={`plan-conflict-name${row.role === "new" ? " is-new" : ""}${row.removed ? " is-removed" : ""}`} title={row.name}>
                        <i style={{ background: row.dot }} />
                        {row.name}
                    </span>
                ))}
            </span>
            {picture}
        </span>
    );
}

