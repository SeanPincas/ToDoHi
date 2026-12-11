// ============================================================================
// tableWoodStyles.ts
// Wooden table (page background) presets + helpers to apply the user's choice.
//
// Every wood shares one real grain image (assets/textures/wood-grain.webp);
// a preset only sets the CSS variables that colour it (styles/textures.css,
// "WOODEN TABLE"). Ids must match the backend enum in models/userModel.js.
// ============================================================================

export interface TableWood {
    id: string;
    name: string;
    /** Wood colour. */
    base: string;
    /** soft-light = gentle grain, overlay = stronger grain. */
    blend: "soft-light" | "overlay";
    /** 0–1: how much a wash of the wood colour softens the grain. */
    veil: number;
    /** 0–1: strength of the warm lamp light at the top-left. */
    glow: number;
}

export const DEFAULT_TABLE_WOOD = "white-oak";

export const TABLE_WOODS: TableWood[] = [
    { id: "white-oak", name: "White Oak", base: "#bd9168", blend: "soft-light", veil: 0, glow: 0.16 },
    { id: "maple", name: "Maple", base: "#ddbf93", blend: "soft-light", veil: 0.25, glow: 0.16 },
    { id: "birch", name: "Birch", base: "#d6b886", blend: "soft-light", veil: 0.2, glow: 0.16 },
    { id: "ash", name: "Ash", base: "#cdbb9b", blend: "soft-light", veil: 0, glow: 0.16 },
    { id: "cherry", name: "Cherry", base: "#99573a", blend: "soft-light", veil: 0, glow: 0.14 },
    { id: "walnut", name: "Walnut", base: "#5b3e2c", blend: "overlay", veil: 0.15, glow: 0.1 },
    { id: "narra", name: "Narra", base: "#a5573a", blend: "soft-light", veil: 0, glow: 0.14 },
    { id: "acacia", name: "Acacia", base: "#8b5a36", blend: "overlay", veil: 0.2, glow: 0.12 },
    { id: "mahogany", name: "Philippine Mahogany", base: "#7a3a2a", blend: "soft-light", veil: 0, glow: 0.12 },
    { id: "kamagong", name: "Kamagong", base: "#2b2420", blend: "overlay", veil: 0.35, glow: 0.05 },
    { id: "whitewash", name: "Whitewashed Oak", base: "#d9d0c3", blend: "soft-light", veil: 0, glow: 0.16 },
    { id: "weathered", name: "Weathered Gray", base: "#8e8880", blend: "overlay", veil: 0.25, glow: 0.12 },
];

const WOOD_STORAGE_KEY = "tableWood";
// The resolved CSS variables, read by the inline script in index.html.
const WOOD_VARS_STORAGE_KEY = "tableWoodVars";

const hexToRgba = (hex: string, alpha: number) => {
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export const getTableWood = (id?: string | null): TableWood =>
    TABLE_WOODS.find((wood) => wood.id === id) ??
    TABLE_WOODS.find((wood) => wood.id === DEFAULT_TABLE_WOOD)!;

/** The CSS variables that paint a wood. Also used inline on preview swatches. */
export const getTableWoodVars = (id?: string | null): Record<string, string> => {
    const wood = getTableWood(id);
    return {
        "--table-wood-base": wood.base,
        "--table-wood-blend": wood.blend,
        "--table-wood-veil": hexToRgba(wood.base, wood.veil),
        "--table-wood-glow": `rgba(255, 240, 215, ${wood.glow})`,
    };
};

/** Last wood seen on this device, so the login page keeps it too. */
export const readCachedTableWood = (): string => {
    try {
        return getTableWood(localStorage.getItem(WOOD_STORAGE_KEY)).id;
    } catch {
        return DEFAULT_TABLE_WOOD;
    }
};

/**
 * Paints the table with the given wood.
 * `persist: false` is for live previews (e.g. while picking in Settings).
 */
export const applyTableWood = (id?: string | null, options: { persist?: boolean } = {}) => {
    const wood = getTableWood(id);
    const root = document.documentElement;
    const vars = getTableWoodVars(wood.id);

    Object.entries(vars).forEach(([name, value]) => {
        root.style.setProperty(name, value);
    });

    if (options.persist !== false) {
        try {
            localStorage.setItem(WOOD_STORAGE_KEY, wood.id);
            localStorage.setItem(WOOD_VARS_STORAGE_KEY, JSON.stringify(vars));
        } catch {
            // Storage can be unavailable (private mode); the wood still applies.
        }
    }

    return wood.id;
};
