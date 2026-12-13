// ============================================================================
// quoteUtils.ts: the quote categories and quote-delay options, used by the
// quote box and the settings page.
// ============================================================================

// ---------------- QUOTE CATEGORIES ----------------
export const QUOTE_CATEGORIES = [
  "Random",
  "Motivation",
  "Success",
  "Life Lessons",
  "Happiness",
  "Love",
  "Wisdom",
  "Courage",
  "Discipline",
  "Friendship",
  "Positive Thinking",
  "Faith",
  "Mindfulness",
  "Growth",
  "Health",
  "Patience"
] as const;

export type QuoteCategory = (typeof QUOTE_CATEGORIES)[number];

// ---------------- QUOTE DELAY (how often a new quote appears) ----------------
export const QUOTE_DELAY_OPTIONS = [5, 10, 30, 45, 60] as const;
export type QuoteDelayMinutes = (typeof QUOTE_DELAY_OPTIONS)[number];

export const QUOTE_DELAY_LABELS: Record<QuoteDelayMinutes, string> = {
  5: "5 Minutes",
  10: "10 Minutes",
  30: "30 Minutes",
  45: "45 Minutes",
  60: "1 Hour"
};
