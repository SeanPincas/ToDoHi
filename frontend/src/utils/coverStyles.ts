// ============================================================================
// coverStyles.ts
// Leather book cover colours: presets + helpers to apply the user's choice.
//
// The cover texture (styles/textures.css) is a colourless grain tile blended
// over the CSS variable --leather-cover-base, so a cover colour is just a hex
// value written to that variable. Any valid #rrggbb works; the presets below
// are curated leather dyes that keep the gold label and cream text readable.
// ============================================================================

export interface CoverPreset {
    id: string;
    name: string;
    color: string;
}

export const DEFAULT_COVER_COLOR = "#1e4276";

export const COVER_PRESETS: CoverPreset[] = [
    { id: "navy", name: "Navy", color: "#1e4276" },
    { id: "oxblood", name: "Oxblood", color: "#5c1e26" },
    { id: "forest", name: "Forest", color: "#24482f" },
    { id: "saddle", name: "Saddle Brown", color: "#6e4425" },
    { id: "charcoal", name: "Charcoal", color: "#2c2f34" },
    { id: "plum", name: "Plum", color: "#4b2c52" },
    { id: "teal", name: "Teal", color: "#1c5055" },
    { id: "tan", name: "Tan", color: "#9a6e43" },
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const COVER_CSS_VAR = "--leather-cover-base";
const COVER_STORAGE_KEY = "coverColor";

/** Returns a lowercase #rrggbb, or the default navy for anything invalid. */
export const normalizeCoverColor = (color?: string | null): string => {
    const trimmed = color?.trim() ?? "";
    return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : DEFAULT_COVER_COLOR;
};

export const getCoverPresetName = (color?: string | null): string => {
    const normalized = normalizeCoverColor(color);
    return COVER_PRESETS.find((preset) => preset.color === normalized)?.name ?? "Custom";
};

/** Last cover colour seen on this device, so the login page keeps it too. */
export const readCachedCoverColor = (): string => {
    try {
        return normalizeCoverColor(localStorage.getItem(COVER_STORAGE_KEY));
    } catch {
        return DEFAULT_COVER_COLOR;
    }
};

/**
 * Paints every leather cover in the app with `color`.
 * `persist: false` is for live previews (e.g. while picking in Settings).
 */
export const applyCoverColor = (color?: string | null, options: { persist?: boolean } = {}) => {
    const normalized = normalizeCoverColor(color);
    document.documentElement.style.setProperty(COVER_CSS_VAR, normalized);

    if (options.persist !== false) {
        try {
            localStorage.setItem(COVER_STORAGE_KEY, normalized);
        } catch {
            // Storage can be unavailable (private mode); the colour still applies.
        }
    }

    return normalized;
};
