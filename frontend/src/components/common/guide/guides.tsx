// ============================================================================
// guides.tsx: the content of every Guide (opened by a <GuideButton guide="…">
// anywhere in the app, shown in the one GuideModal). To add a guide, add an
// entry here and drop a GuideButton next to the thing it explains.
// ============================================================================
import React from "react";

export interface Guide {
    title: string;
    /** one line under the title: what this is, in plain words */
    intro: React.ReactNode;
    /** the main points, one per ruled line */
    points: React.ReactNode[];
    /** an optional worked example (a small picture or a few lines) */
    example?: React.ReactNode;
    /** an optional last word (a reassurance or a tip) */
    note?: React.ReactNode;
}

/** A day drawn as a strip: where it starts and ends (for the examples). */
const DayStrip: React.FC<{ from: string; to: string; label: string; before: string; after: string }> = ({
    from,
    to,
    label,
    before,
    after,
}) => (
    <span className="guide-strip" aria-hidden="true">
        <span className="guide-strip-side">{before}</span>
        <span className="guide-strip-day">
            <small>{from}</small>
            <b>{label}</b>
            <small>{to}</small>
        </span>
        <span className="guide-strip-side">{after}</span>
    </span>
);

export const GUIDES = {
    "dark-theme": {
        title: "How Dark mode works",
        intro: (
            <>
                <b>Dark mode</b> is its own look, not a darker shade of your picks.
            </>
        ),
        points: [
            <>A <b>black leather notebook</b> on a <b>dark wood desk</b>, slate pages in chalk-white ink.</>,
            <>A <b>chalk bookmark</b> and a <b>blackboard memo board</b> with a chalk name plate.</>,
            <>Your cover, table, bookmark, frame, wallpaper and name plate picks are for <b>light mode</b>.</>,
        ],
        note: "Your light picks stay saved: switch back to Light and they're all there.",
    },
    "reset-hour": {
        title: "How Reset Hour works",
        intro: (
            <>
                <b>Reset Hour</b> is when your day ends and a new one begins. It doesn't have to be midnight.
            </>
        ),
        points: [
            <>It's <b>not</b> a timer, and it never deletes anything.</>,
            <>Tasks still pending at the reset count as <b>missed</b> and wait in Review Last Active Day.</>,
            <>Your day's stats and the streak count by these days.</>,
        ],
        example: (
            <>
                <p>With Reset Hour at <b>22:00</b>, “today” runs from 22:00 yesterday to 22:00 tonight:</p>
                <DayStrip from="22:00" to="22:00" label="Today" before="yesterday" after="tomorrow" />
                <p>A task added at 21:30 belongs to today; one added at 22:30 belongs to tomorrow.</p>
            </>
        ),
        note: "Changing it later never marks old tasks as missed.",
    },
    streak: {
        title: "How the streak works",
        intro: <>Your streak counts the days in a row you kept your plan.</>,
        points: [
            <>A day counts once <b>80% of its plans</b> are ticked off. It needn't be all of them.</>,
            <>Switching the day to <b>Day: Done</b> counts it too. A day with no plans never counts.</>,
            <>Forgot to tick something before bed? <b>Yesterday's plans</b> can still be ticked today.</>,
            <>On the calendar, the cells ringed in <b>red</b> are your longest streak.</>,
        ],
        note: "The streak follows your Reset Hour, so a late night still counts for the day you planned.",
    },
} satisfies Record<string, Guide>;

export type GuideKey = keyof typeof GUIDES;
