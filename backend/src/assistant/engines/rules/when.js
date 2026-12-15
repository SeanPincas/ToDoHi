// Date and time phrases -> { dateKey, start, end, ambiguous }.
// Pure functions with a fixed "now" passed in, so they are easy to test.
//
//   parseWhen(text, { todayKey, nowTime })
//     dateKey   "YYYY-MM-DD" or null (no date words)
//     dateText  the matched date words ("tomorrow"), or null
//     start/end "HH:mm" or null
//     ambiguous null, or { raw, am, pm, amLabel, pmLabel } when a time has no
//               am/pm and nothing else says which ("at 9", "from 5 to 6"):
//               the engine asks instead of guessing. `am` / `pm` are `raw`
//               rewritten with explicit am/pm, so the original message can be
//               re-sent with the answer filled in.
//
// A time counts as clear when it has am/pm, is 0 or 13-23 ("21:00"), has a
// leading zero ("09:00"), or the message says the part of day ("tonight",
// "this morning", "evening"). Bare numbers without "at" / a colon / am-pm are
// not times ("add 3 eggs").

const { formatClock } = require("../../timeFormat.js");
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const WEEKDAY_SHORT = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const NUMBER_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const MERIDIEM = "(a\\.?m\\.?|p\\.?m\\.?)";

// ----------------------------- date helpers -----------------------------

function shiftKey(key, days) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

function weekdayOf(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function makeKey(y, m, d) {
    const key = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    return shiftKey(key, 0) === key ? key : null; // rejects feb 31
}

/** "dec 20" asked in mid-December: this year; "jan 3": next year once it is > ~6 months back. */
function nearestYearKey(todayKey, month, day) {
    const year = Number(todayKey.slice(0, 4));
    const thisYear = makeKey(year, month, day);
    if (!thisYear) return null;
    if (thisYear < shiftKey(todayKey, -183)) return makeKey(year + 1, month, day);
    return thisYear;
}

const toMinutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const fromMinutes = (mins) => {
    const m = ((mins % 1440) + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** "17:30" -> "5:30 PM" */
/** "HH:mm" -> "2:30 PM" or "14:30": the user's Time Format (assistant/timeFormat.js) */
function timeLabel(hhmm) {
    return formatClock(hhmm);
}

// ----------------------------- dates -----------------------------

function findDate(text, todayKey) {
    const tries = [
        [/\bday after tomorrow\b/, () => shiftKey(todayKey, 2)],
        [/\b(tomorrow|tmrw?|tmr)\b/, () => shiftKey(todayKey, 1)],
        [/\byesterday\b/, () => shiftKey(todayKey, -1)],
        [/\b(today|tonight|this (morning|afternoon|evening))\b/, () => todayKey],
        [/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => makeKey(+m[1], +m[2], +m[3])],
        [new RegExp(`\\b${MONTH_RE}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`), (m) =>
            nearestYearKey(todayKey, MONTHS.indexOf(m[1].slice(0, 3)) + 1, +m[2])],
        [new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`), (m) =>
            nearestYearKey(todayKey, MONTHS.indexOf(m[2].slice(0, 3)) + 1, +m[1])],
        [/\bin (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten) (day|week)s?\b/, (m) => {
            const n = NUMBER_WORDS[m[1]] ?? Number(m[1]);
            return shiftKey(todayKey, n * (m[2] === "week" ? 7 : 1));
        }],
        [/\bnext week\b/, () => shiftKey(todayKey, 7)],
        [new RegExp(`\\b(?:(next|this|on)\\s+)?(${WEEKDAYS.join("|")})\\b|\\b(next|this|on)\\s+(${Object.keys(WEEKDAY_SHORT).join("|")})\\b`), (m) => {
            const target = m[2] ? WEEKDAYS.indexOf(m[2]) : WEEKDAY_SHORT[m[4]];
            const prefix = m[1] || m[3];
            let ahead = (target - weekdayOf(todayKey) + 7) % 7;
            if (ahead === 0 && prefix === "next") ahead = 7; // "next friday" on a Friday = a week on
            return shiftKey(todayKey, ahead);
        }],
        [/\bon the (\d{1,2})(?:st|nd|rd|th)\b/, (m) => {
            const [y, mo] = todayKey.split("-").map(Number);
            const day = +m[1];
            const here = makeKey(y, mo, day);
            if (here && here >= todayKey) return here;
            return mo === 12 ? makeKey(y + 1, 1, day) : makeKey(y, mo + 1, day);
        }],
    ];
    for (const [re, fn] of tries) {
        const m = text.match(re);
        if (m) {
            const key = fn(m);
            if (key) return { dateKey: key, dateText: m[0], index: m.index };
        }
    }
    return { dateKey: null, dateText: null };
}

// ----------------------------- times -----------------------------

function partOfDayHint(text) {
    if (/\b(tonight|evening|night|afternoon|after work|dinner)\b/.test(text)) return "pm";
    if (/\b(morning|breakfast|before work)\b/.test(text)) return "am";
    return null;
}

const meridiemOf = (s) => (s ? (s[0] === "a" ? "am" : "pm") : null);

/** One clock reading -> { mins | null, clear } */
function readClock(hStr, mStr, mer) {
    const h = Number(hStr);
    const min = mStr ? Number(mStr) : 0;
    if (!Number.isInteger(h) || min > 59) return null;
    if (mer) {
        if (h < 1 || h > 12) return null;
        return { mins: ((h % 12) + (mer === "pm" ? 12 : 0)) * 60 + min, clear: true };
    }
    if (h > 23) return null;
    const clear = h === 0 || h >= 13 || (hStr.length === 2 && hStr[0] === "0");
    return { mins: h * 60 + min, clear, h, min };
}

const withMer = (h, min, mer) => ((h % 12) + (mer === "pm" ? 12 : 0)) * 60 + min;
const rawTime = (h, min, mer) => `${h}${min ? `:${String(min).padStart(2, "0")}` : ""}${mer}`;

function findTime(text, ctx, hint) {

    if (/\bnoon\b/.test(text)) return { start: "12:00", raw: (text.match(/\b(at\s+)?noon\b/) || [])[0] };
    if (/\bmidnight\b/.test(text)) return { start: "00:00", raw: (text.match(/\b(at\s+)?midnight\b/) || [])[0] };

    const rel = text.match(/\bin (\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten|half an) (hour|hr|minute|min)s?\b/);
    if (rel && ctx.nowTime) {
        const n = rel[1] === "half an" ? 0.5 : NUMBER_WORDS[rel[1]] ?? Number(rel[1]);
        const delta = Math.round(n * (rel[2].startsWith("h") ? 60 : 1));
        const total = toMinutes(ctx.nowTime) + delta;
        return { start: fromMinutes(total), dayOffset: Math.floor(total / 1440), raw: rel[0] };
    }

    // ranges: "5-6pm", "from 5 to 6", "9:30 am - 11", "13:00-14:00"
    const range = text.match(new RegExp(
        `(?:\\bfrom\\s+|\\b)(\\d{1,2})(?::(\\d{2}))?\\s*${MERIDIEM}?\\s*(?:-|–|—|\\bto\\b|\\buntil\\b|\\btill\\b)\\s*(\\d{1,2})(?::(\\d{2}))?\\s*${MERIDIEM}?(?![\\d:])`));
    if (range) {
        const m1 = meridiemOf(range[3]);
        const m2 = meridiemOf(range[6]);
        const a = readClock(range[1], range[2], m1);
        const b = readClock(range[4], range[5], m2);
        if (a && b) {
            let s = a.mins;
            let e = b.mins;
            if (!m1 && m2 && !a.clear) {            // "5-6pm", "11-1pm"
                s = withMer(a.h, a.min, m2);
                if (s >= e) s = withMer(a.h, a.min, m2 === "pm" ? "am" : "pm");
            } else if (m1 && !m2 && !b.clear) {     // "11am-1"
                e = withMer(b.h, b.min, m1);
                if (e <= s) e = withMer(b.h, b.min, m1 === "pm" ? "am" : "pm");
            } else if (!m1 && !m2 && !(a.clear || b.clear)) {
                if (hint) {
                    s = withMer(a.h, a.min, hint);
                    e = withMer(b.h, b.min, hint);
                    if (e <= s) e = withMer(b.h, b.min, hint === "am" ? "pm" : "am");
                } else {
                    // "from 5 to 6": ask. AM option keeps 11-1 as 11am-1pm.
                    const amS = withMer(a.h, a.min, "am");
                    let amE = withMer(b.h, b.min, "am");
                    let amEMer = "am";
                    if (amE <= amS) { amE = withMer(b.h, b.min, "pm"); amEMer = "pm"; }
                    const pmS = withMer(a.h, a.min, "pm");
                    let pmE = withMer(b.h, b.min, "pm");
                    let pmEMer = "pm";
                    if (pmE <= pmS) { pmE = withMer(b.h, b.min, "am"); pmEMer = "am"; }
                    const raw = range[0].trim();
                    const core = raw.replace(/^from\s+/, "");
                    const sep = core.match(/\s*(-|–|—|to|until|till)\s*/)[0];
                    const lead = raw.startsWith("from") ? "from " : "";
                    return {
                        start: null,
                        end: null,
                        ambiguous: {
                            raw,
                            am: `${lead}${rawTime(a.h, a.min, "am")}${sep}${rawTime(b.h, b.min, amEMer)}`,
                            pm: `${lead}${rawTime(a.h, a.min, "pm")}${sep}${rawTime(b.h, b.min, pmEMer)}`,
                            amLabel: `${timeLabel(fromMinutes(amS))} – ${timeLabel(fromMinutes(amE))}`,
                            pmLabel: `${timeLabel(fromMinutes(pmS))} – ${timeLabel(fromMinutes(pmE))}`,
                        },
                    };
                }
            }
            // otherwise both are clear ("13:00-14:00"), or one side is 24-hour ("9-17")
            return { start: fromMinutes(s), end: fromMinutes(e), raw: range[0].trim() };
        }
    }

    // single: "at 9", "9pm", "9:30", "@ 7", "by 5", "around 6:15 pm"
    const singles = [
        new RegExp(`\\b(?:at|@|by|around|before)\\s+(\\d{1,2})(?::(\\d{2}))?\\s*${MERIDIEM}?(?![\\d:])`),
        new RegExp(`\\b(\\d{1,2})(?::(\\d{2}))?\\s*${MERIDIEM}(?![a-z])`),
        /\b(\d{1,2}):(\d{2})\b()/,
    ];
    let single = null;
    for (const re of singles) {
        single = text.match(re);
        if (single) break;
    }
    if (single) {
        const [, hStr, mStr, merStr] = single;
        const mer = meridiemOf(merStr);
        const t = readClock(hStr, mStr, mer);
        if (t) {
            if (t.clear) return { start: fromMinutes(t.mins), raw: single[0].trim() };
            if (hint) return { start: fromMinutes(withMer(t.h, t.min, hint)), raw: single[0].trim() };
            const raw = single[0].trim();
            const num = raw.match(/\d{1,2}(?::\d{2})?/)[0];
            return {
                start: null,
                ambiguous: {
                    raw,
                    am: raw.replace(num, `${num}am`),
                    pm: raw.replace(num, `${num}pm`),
                    amLabel: timeLabel(fromMinutes(withMer(t.h, t.min, "am"))),
                    pmLabel: timeLabel(fromMinutes(withMer(t.h, t.min, "pm"))),
                },
            };
        }
    }
    return { start: null };
}

// ----------------------------- main -----------------------------

function parseWhen(input, ctx) {
    let text = String(input || "").toLowerCase();
    const date = findDate(text, ctx.todayKey);
    // keep "dec 20" / "2026-12-20" digits out of the time search
    const timeText = date.dateText ? text.replace(date.dateText, " ") : text;
    const time = findTime(timeText, ctx, partOfDayHint(text));
    let dateKey = date.dateKey;
    if (time.dayOffset) dateKey = shiftKey(dateKey ?? ctx.todayKey, time.dayOffset);
    // an end said on its own: "… at 3pm, ending at 5pm", "deadline 5pm", "for 2 hours"
    const ending = time.start && !time.end ? findEnd(time.raw ? timeText.replace(time.raw, " ") : timeText, time.start) : null;
    return {
        dateKey,
        dateText: date.dateText,
        start: time.start ?? null,
        end: time.end ?? ending?.end ?? null,
        ambiguous: time.ambiguous ?? null,
        /** the matched time words ("at 9pm", "5-6pm"), to cut from a title */
        timeText: time.raw ?? time.ambiguous?.raw ?? null,
        /** the separate end words ("ending at 5pm"), also cut from a title */
        endText: ending?.raw ?? null,
    };
}

/**
 * The end of a plan said apart from its start: "ending at 5pm", "ends 8",
 * "end time 8pm", "finish at 5", "deadline 5pm", "until 5", "for 2 hours",
 * "for 90 minutes". Without am/pm: the first such time after the start
 * (or, after an evening start, the small hours: past midnight).
 * -> null | { end: "HH:mm", raw }
 */
const END_WORDS = /(?:,\s*|\s+and\s+|\s+)(?:it\s+)?(?:ending|ends?(?:\s+time)?|finish(?:es|ing)?|deadline(?:\s+is)?|until|till|til|up\s+to|done\s+by)\s*(?:at|by|is|:)?\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)?(?![\d:])/;
const FOR_LENGTH = /(?:,\s*|\s+and\s+|\s+)for\s+(an?|\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)(\s+and\s+a\s+half)?\b/;
function findEnd(text, start) {
    const from = toMinutes(start);
    const len = text.match(FOR_LENGTH);
    if (len) {
        const n = /^an?$/.test(len[1]) ? 1 : Number(len[1]);
        const minutes = (/^h/.test(len[2]) ? n * 60 : n) + (len[3] ? 30 : 0);
        if (minutes > 0) return { end: fromMinutes((from + Math.round(minutes)) % 1440), raw: len[0].trim() };
    }
    const m = text.match(END_WORDS);
    if (!m) return null;
    let h = Number(m[1]);
    const min = Number(m[2] || 0);
    if (h > 23 || min > 59) return null;
    if (m[3]) {
        if (h < 1 || h > 12) return null;
        h = (h % 12) + (m[3].startsWith("p") ? 12 : 0);
        return { end: fromMinutes(h * 60 + min), raw: m[0].trim() };
    }
    for (const cand of h < 12 ? [h, h + 12] : [h]) {
        if (cand * 60 + min > from) return { end: fromMinutes(cand * 60 + min), raw: m[0].trim() };
    }
    return { end: fromMinutes(h * 60 + min), raw: m[0].trim() }; // past midnight
}

/**
 * Re-sends a message with the clarified time filled in:
 * applyAnswer("Add rice tomorrow at 9", "at 9", "at 9pm") -> "Add rice tomorrow at 9pm".
 * Case-insensitive, first match only; returns null if `raw` isn't there.
 */
function applyAnswer(message, raw, replacement) {
    const at = String(message).toLowerCase().indexOf(String(raw).toLowerCase());
    if (at < 0) return null;
    return message.slice(0, at) + replacement + message.slice(at + raw.length);
}

module.exports = { parseWhen, applyAnswer, timeLabel, shiftKey, weekdayOf, toMinutes, fromMinutes };
