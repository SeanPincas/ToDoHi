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
    review: {
        title: "How Review Last Active Day works",
        intro: <>When a new day starts, the tasks from your last active day wait here for a decision.</>,
        points: [
            <>Pick the tasks to <b>bring back</b> as fresh tasks today, or press <b>Repeat All</b>.</>,
            <>The rest go to the <b>Task Archive</b> and stay there for <b>30 days</b>, then delete themselves.</>,
            <><b>Delete All</b> sends none back and empties the list now.</>,
            <><b>Later</b> closes this page; tick <b>Remind me again in 3 hours</b> to see it again.</>,
        ],
        note: "Nothing is lost by closing it: the archive keeps every task for its 30 days.",
    },
    archive: {
        title: "How the Task Archive works",
        intro: <>Finished and missed tasks rest here until their days run out, then delete themselves.</>,
        points: [
            <>Tap a task to <b>read</b> it.</>,
            <>Press the green <b>Repeat</b> button to bring tasks back as fresh tasks today, or the red <b>Delete</b> button to remove them now.</>,
            <>Use <b>Filters</b>, the sort buttons and <b>All · Done · Missed</b> to find a task quickly.</>,
        ],
        note: "Each task shows how many days it has left before it deletes itself.",
    },
    assistant: {
        title: "How Todo-kun works",
        intro: <><b>Todo-kun</b> is ToDoHi's AI helper. Ask about your day in plain words, or how ToDoHi works.</>,
        points: [
            <>Try <b>“What's left today?”</b>, <b>“What's on my plan tomorrow?”</b> or <b>“How does the streak work?”</b></>,
            <><b>Quick questions</b> like these are answered right away. Harder ones get an <b>AI answer</b>.</>,
            <>The <b>ring</b> by the send button shows today's AI use. Tap it to see what's left.</>,
            <>Ask him to <b>add</b> things: <b>“add buy rice tomorrow at 9pm”</b>, <b>“plan gym 5-6pm today”</b>, <b>“memo: call mom”</b>. Each one gets a receipt with <b>Undo</b>.</>,
            <>He won't overwrite a plan: if a time clashes, he tells you. He <b>can't tick, edit or delete</b> things yet.</>,
        ],
        note: "Everything resets at midnight. The chat clears when you reload or log out.",
    },
} satisfies Record<string, Guide>;

export type GuideKey = keyof typeof GUIDES;
