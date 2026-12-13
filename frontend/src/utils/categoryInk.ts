// ============================================================================
// categoryInk.ts
// One ink colour per category, shared by the Daily Planner dial and the
// dashboard charts, so a category always reads the same colour.
// ============================================================================

export const CATEGORY_INK: Record<string, string> = {
    work: "#2f6475",
    study: "#6b4f9a",
    learning: "#6b4f9a",
    fitness: "#3d6b38",
    health: "#3d6b38",
    "self-care": "#5b8a5a",
    cooking: "#b06a1c",
    shopping: "#b06a1c",
    errands: "#9a6a38",
    relax: "#8e3229",
    social: "#b0476a",
    praying: "#7a5a9a",
    hobby: "#c07a2a",
    creative: "#c07a2a",
    finance: "#2f6475",
    cleaning: "#4f7d8a",
    maintenance: "#4f7d8a",
    "pet-care": "#8a6a3a",
    travel: "#3a6aa0",
    others: "#6f6a60",
};

export const inkFor = (category: string): string => CATEGORY_INK[category] ?? CATEGORY_INK.others;
