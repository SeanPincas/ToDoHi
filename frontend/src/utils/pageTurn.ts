// ============================================================================
// pageTurn.ts
// Turning between two notebook-page modals (Review Last Active Day <-> Task
// Archive). Spiral pages turn on their left edge:
//   forward: the current page turns away to the left (is-turning-away),
//            then the next page lies there (is-turned-in: a shadow lifts)
//   back:    the previous page turns back in from the left (is-turning-back)
// The page being opened learns the direction from its modal data (turnIn).
// CSS: components/common/modals/TaskReviewPages.css
// ============================================================================
import { useCallback, useEffect, useRef, useState } from "react";

export type TurnDirection = "forward" | "back";

/** how long the page takes to turn away (keep in step with the CSS) */
export const PAGE_TURN_MS = 520;

const reducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * turnAway(next) plays the turn-away, then runs next (open the other page).
 * With reduced motion it runs next at once.
 */
export const usePageTurn = () => {
    const [isTurningAway, setIsTurningAway] = useState(false);
    const timer = useRef<number | undefined>(undefined);

    useEffect(() => () => window.clearTimeout(timer.current), []);

    const turnAway = useCallback((next: () => void) => {
        if (reducedMotion()) {
            next();
            return;
        }
        setIsTurningAway(true);
        timer.current = window.setTimeout(() => {
            setIsTurningAway(false);
            next();
        }, PAGE_TURN_MS);
    }, []);

    return { isTurningAway, turnAway };
};

/** class names for a page (and its overlay) from its turn state */
export const turnClasses = (turnIn: TurnDirection | undefined, isTurningAway: boolean) => ({
    overlay: turnIn ? "is-turned" : "",
    page: [
        isTurningAway ? "is-turning-away" : "",
        turnIn === "forward" ? "is-turned-in" : "",
        turnIn === "back" ? "is-turning-back" : "",
    ].join(" "),
});

/** modal data to return to, without a turn (so going back from View task doesn't animate) */
export const withoutTurn = <T extends Record<string, unknown> | null | undefined>(data: T) =>
    data ? { ...data, turnIn: undefined } : data;
