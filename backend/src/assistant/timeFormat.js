// ============================================================================
// timeFormat.js: the user's Time Format ("12h" -> "2:30 PM", "24h" -> "14:30")
// for everything Todo-kun writes during one request. The route sets it once
// per request (AsyncLocalStorage, so two people's requests never mix), and
// the time labels in tools.js and rules/when.js read it.
// ============================================================================
const { AsyncLocalStorage } = require("node:async_hooks");

const store = new AsyncLocalStorage();

/** Express middleware: this request's replies use the signed-in user's format */
function withTimeFormat(req, _res, next) {
    const format = req.user?.preference?.timeFormat === "24h" ? "24h" : "12h";
    store.run(format, next);
}

const currentFormat = () => store.getStore() ?? "12h";

/** "HH:mm" -> "2:30 PM" or "14:30", in this request's format */
function formatClock(hhmm) {
    const h = Number(String(hhmm).slice(0, 2));
    const mm = String(hhmm).slice(3, 5);
    if (currentFormat() === "24h") return `${String(h).padStart(2, "0")}:${mm}`;
    return `${h % 12 === 0 ? 12 : h % 12}:${mm} ${h < 12 ? "AM" : "PM"}`;
}

/** a short range: "4–7 PM", "4:30–5:30 PM", "11 AM–1 PM"; 24-hour "16:00–19:00" */
function formatRange(a, b) {
    if (currentFormat() === "24h") return `${formatClock(a)}–${formatClock(b)}`;
    const part = (hhmm) => {
        const h = Number(String(hhmm).slice(0, 2));
        const mm = String(hhmm).slice(3, 5);
        return { text: `${h % 12 === 0 ? 12 : h % 12}${mm === "00" ? "" : `:${mm}`}`, mer: h < 12 ? "AM" : "PM" };
    };
    const x = part(a);
    const y = part(b);
    return x.mer === y.mer ? `${x.text}–${y.text} ${y.mer}` : `${x.text} ${x.mer}–${y.text} ${y.mer}`;
}

module.exports = { withTimeFormat, currentFormat, formatClock, formatRange };
