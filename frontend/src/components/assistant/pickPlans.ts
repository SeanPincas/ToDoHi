// ============================================================================
// pickPlans.ts: the maths behind "Choose which plans" on a plan clash.
// The new plan gets the asked time MINUS the plans left unticked (it may split
// into parts); the ticked plans are trimmed or removed the way the app's own
// Add Plan does it (backend utils/helpers.js overwriteExistingPlans).
// ============================================================================
import type { AssistantPickPlans, AssistantProposalItem } from "../../api/assistantApi";
import type { TimelineData, TimelineRow } from "../dailyPlan/ConflictTimeline";
import { formatRangeMinutes } from "../../utils/timeFormat";

type Range = [number, number];

/** the parts of `r` not covered by any of `cut` (parts under 5 minutes dropped) */
export const minus = (r: Range, cut: Range[]): Range[] => {
    const out: Range[] = [];
    let at = r[0];
    for (const [a, b] of [...cut].sort((x, y) => x[0] - y[0])) {
        if (b <= at || a >= r[1]) continue;
        if (a > at) out.push([at, Math.min(a, r[1])]);
        at = Math.max(at, b);
    }
    if (at < r[1]) out.push([at, r[1]]);
    return out.filter(([a, b]) => b - a >= 5);
};

/** what's left of an old plan after a new one takes [ns, ne] (the app's rule) */
const overwrite = (old: Range | null, [ns, ne]: Range): Range | null => {
    if (!old) return null;
    const [ps, pe] = old;
    if (pe <= ns || ps >= ne) return old; // no overlap
    if (ns <= ps && ne >= pe) return null; // fully covered: removed
    // the new one covers its start, or sits in its middle: it keeps the part after
    if (ns <= ps || (ns > ps && ne < pe)) return [ne, pe];
    return [ps, ns]; // the new one covers its end
};

/** the new plan's parts for these ticked plans */
export const piecesFor = (data: AssistantPickPlans, ticked: Set<string>): Range[] =>
    minus(data.asked, data.clashes.filter((c) => !ticked.has(c.key)).map((c) => [c.start, c.end] as Range));

/** the picture for these ticked plans (same look as the other clash choices) */
export const pictureFor = (data: AssistantPickPlans, ticked: Set<string>): TimelineData => {
    const pieces = piecesFor(data, ticked);
    const rows: TimelineRow[] = [{
        key: "new",
        name: data.title,
        role: "new",
        dot: data.dot,
        segs: [
            ...pieces.map(([s, e]) => ({ s, e })),
            ...minus(data.asked, pieces).map(([s, e]) => ({ s, e, ghost: true })),
        ],
    }];
    for (const c of data.clashes) {
        const own: Range = [c.start, c.end];
        let left: Range | null = own;
        if (ticked.has(c.key)) for (const p of pieces) left = overwrite(left, p);
        rows.push({
            key: c.key,
            name: c.title,
            role: "old",
            dot: c.dot,
            segs: [
                ...(left ? [{ s: left[0], e: left[1] }] : []),
                ...minus(own, left ? [left] : []).map(([s, e]) => ({ s, e, ghost: true })),
            ],
            removed: !left || undefined,
        });
    }
    const all = rows.flatMap((r) => r.segs.flatMap((g) => [g.s, g.e])).concat(data.asked);
    const bands = data.clashes
        .map((c) => [Math.max(data.asked[0], c.start), Math.min(data.asked[1], c.end)] as [number, number])
        .filter(([a, b]) => b > a);
    return { lo: Math.max(0, Math.min(...all) - 30), hi: Math.min(1440, Math.max(...all) + 30), bands, rows };
};

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** the Add card items: one plan per part (at most 3, the limit per message) */
export const itemsFor = (data: AssistantPickPlans, ticked: Set<string>): AssistantProposalItem[] =>
    piecesFor(data, ticked).slice(0, 3).map(([s, e]) => ({
        tool: "add_plan",
        // replace: lets it take time from the ticked plans (only those overlap it)
        input: { ...data.plan, start: hhmm(s), end: hhmm(e), replace: true },
        type: "plan",
        label: String(data.plan.title ?? data.title),
        when: formatRangeMinutes(s, e),
    }));
