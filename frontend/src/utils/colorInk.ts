// ============================================================================
// colorInk.ts
// Is a task colour too pale to draw a line or text with? (white, cream,
// light grey...). Then the pen ink is used for lines, and the real colour only
// for fills, tapes and swatches.
// ============================================================================

/** true for missing colours and anything lighter than ~80% luminance */
export const isPaleColor = (hex?: string | null): boolean => {
    if (!hex) return true;
    let h = hex.trim().replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    if (!/^[0-9a-f]{6}$/i.test(h)) return true;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return luminance > 0.62;
};

/** Text colour that reads on a filled background: dark ink on light fills, paper-white on dark ones. */
export const readableInk = (hex?: string | null): string => {
    if (!hex) return "#1b2a4a";
    let h = hex.trim().replace("#", "");
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    if (!/^[0-9a-f]{6}$/i.test(h)) return "#1b2a4a";
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    return luminance > 0.36 ? "#1b2a4a" : "#fffdf8";
};
