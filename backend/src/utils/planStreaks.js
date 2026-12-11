// ============================================================================
// planStreaks.js
// The day streak, worked out from the Daily Plan history itself, so it always
// matches the dashboard heatmap and can't drift or double count.
//   streak day = a day with at least 80% of its plans ticked off (a grace:
//                it needn't be all of them), or one switched to Day: Done
//   current    = consecutive streak days ending today (if today is done) or
//                yesterday (today still in progress doesn't break it)
//   longest    = the longest run of consecutive streak days ever
// Plan dates are the user's local calendar days (YYYY-MM-DD); "today" uses the
// app time zone (resetCycle.js), not UTC.
// ============================================================================

const DailyPlan = require("../models/dailyPlanModel.js");
const User = require("../models/userModel.js");
const { DEFAULT_APP_TIME_ZONE } = require("./resetCycle.js");

const DAY_MS = 24 * 60 * 60 * 1000;

/** YYYY-MM-DD of `date` in the app time zone. */
const localDateKey = (date = new Date(), timeZone = DEFAULT_APP_TIME_ZONE) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);

/** key ± days (calendar maths in UTC on the key itself, so no zone drift). */
const shiftKey = (key, days) => {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d) + days * DAY_MS).toISOString().slice(0, 10);
};

/** Share of a day's plans that must be ticked for it to count (80%). */
const STREAK_SHARE = 0.8;

/** Does this day count toward the streak? (a DailyPlan doc, lean or not) */
function countsForStreak(day) {
    if (!day) return false;
    if (day.status === "completed") return true; // Day: Done = everything done
    const plans = day.dailyPlan || [];
    if (!plans.length) return false;
    const done = plans.filter((p) => p.isDone).length;
    return done / plans.length >= STREAK_SHARE;
}

/** Pure: streaks from a set of completed date keys. */
function streaksFromDates(completedKeys, todayKey) {
    const done = new Set(completedKeys);

    let current = 0;
    let cursor = done.has(todayKey) ? todayKey : shiftKey(todayKey, -1);
    while (done.has(cursor)) {
        current += 1;
        cursor = shiftKey(cursor, -1);
    }

    let longest = 0;
    let run = 0;
    let previous = null;
    [...done].sort().forEach((key) => {
        run = previous && shiftKey(previous, 1) === key ? run + 1 : 1;
        longest = Math.max(longest, run);
        previous = key;
    });

    return { dailyStreak: current, longestStreak: Math.max(longest, current) };
}

/** Streaks for one user, from the days that count (see countsForStreak). */
async function computePlanStreaks(userId, now = new Date()) {
    const days = await DailyPlan.find({ userId: String(userId) }).select("date status dailyPlan.isDone").lean();
    return streaksFromDates(days.filter(countsForStreak).map((day) => day.date), localDateKey(now));
}

/** Recompute and save stats.dailyStreak / stats.longestStreak. Idempotent. */
async function syncPlanStreaks(userId, now = new Date()) {
    const streaks = await computePlanStreaks(userId, now);
    await User.findByIdAndUpdate(userId, {
        $set: {
            "stats.dailyStreak": streaks.dailyStreak,
            "stats.longestStreak": streaks.longestStreak,
        },
    });
    return streaks;
}

module.exports = {
    shiftKey,
    STREAK_SHARE,
    countsForStreak,
    computePlanStreaks,
    localDateKey,
    streaksFromDates,
    syncPlanStreaks,
};
