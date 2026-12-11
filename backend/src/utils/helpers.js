// --------------------------- VALID CATEGORY LIST ---------------------------
const validCategories = [
    'cleaning', 'work', 'study', 'fitness', 'health', 'cooking',
    'relax', 'praying', 'hobby', 'social', 'self-care', 'finance',
    'errands', 'pet-care', 'learning', 'creative', 'maintenance',
    'shopping', 'travel', 'others'
];

// --------------------------- HELPER #1: Validate HH:mm ---------------------------
function isValidTimeFormat(str) {
    return /^([01]\d|2[0-3]):([0-5]\d)$/.test(str);
}

// --------------------------- HELPER #2: HH:mm → minutes ---------------------------
function timeToMinutes(str) {
    const [h, m] = str.split(":").map(Number);
    return h * 60 + m;
}

// --------------------------- HELPER #3: minutes → HH:mm ---------------------------
function minutesToTime(mins) {
    let h = Math.floor(mins / 60) % 24;
    let m = mins % 60;
    return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
}

// --------------------------- HELPER #4: Handle Overnight Plans ---------------------------
function splitOverMidnight(startMin, endMin) {
    // Normal same-day plan (no wrap)
    if (endMin > startMin) {
        return [
            { start: startMin, end: endMin, isNextDay: false }
        ];
    }

    // Wraps across midnight → split into two
    return [
        { start: startMin, end: 1440, isNextDay: false }, // first half until midnight
        { start: 0, end: endMin, isNextDay: true }        // second half start of next day
    ];
}

// --------------------------- HELPER #5: Overwrite Logic ---------------------------
function overwriteExistingPlans(existingPlans, newStart, newEnd) {
    // Plain copies, not the stored sub-documents: changing those in place and
    // putting them back made Mongoose save only the new plan's $push, so the
    // trimmed times were never written.
    return existingPlans
        .map((stored) => (typeof stored?.toObject === "function" ? stored.toObject() : { ...stored }))
        .flatMap((plan) => {
            const pStart = timeToMinutes(plan.startTime);
            const pEnd = timeToMinutes(plan.endTime);

            // No overlap
            if (pEnd <= newStart || pStart >= newEnd) return [plan];

            // new fully covers old: removed
            if (newStart <= pStart && newEnd >= pEnd) return [];

            // new covers the start part of old, or sits in its middle: old keeps the part after
            if (newStart <= pStart || (newStart > pStart && newEnd < pEnd)) {
                plan.startTime = minutesToTime(newEnd);
            }
            // new covers the end part of old
            else {
                plan.endTime = minutesToTime(newStart);
            }
            plan.duration = (timeToMinutes(plan.endTime) - timeToMinutes(plan.startTime) + 1440) % 1440 || 1440;
            return [plan];
        });
}

// --------------------------- HELPER #6: Get Next Date ---------------------------
function getNextDay(dateStr) {
    const date = new Date(dateStr);
    date.setDate(date.getDate() + 1);
    return date.toISOString().split("T")[0];
}

// --------------------------- HELPER #7: Check if date is TODAY ---------------------------
function isToday(date) {
    const d = new Date(date);
    const now = new Date();

    return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
    );
}

// --------------------------- HELPER #8: Check if date is YESTERDAY ---------------------------
function isYesterday(date) {
    const d = new Date(date);
    const now = new Date();
    now.setDate(now.getDate() - 1);

    return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
    );
}

// Export everything
module.exports = {
    validCategories,
    isValidTimeFormat,
    timeToMinutes,
    minutesToTime,
    splitOverMidnight,
    overwriteExistingPlans,
    getNextDay,
    isToday,
    isYesterday
};