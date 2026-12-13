// ============================================================================
// NamePlate.tsx: the Memo Board's name, lettered in the user's chosen style
// (utils/namePlateStyles.ts). Styles that set letters one by one (magazine
// cut-outs, letter stickers, letter tiles) vary each letter from a fixed
// seed, so a name always looks the same.
// ============================================================================
import React from "react";
import { normalizeNamePlateStyle } from "../../utils/namePlateStyles";
import "./NamePlate.css";

interface Props {
    text: string;
    style?: string | null;
    /** heading level / element: the board title is an h1 */
    as?: "h1" | "div";
    className?: string;
}

const RANSOM_FONTS = [
    "'Abril Fatface', serif",
    "'Bungee', sans-serif",
    "'Lobster', cursive",
    "'Bebas Neue', sans-serif",
    "'Oswald', sans-serif",
    "'Playfair Display', serif",
    "'Courier Prime', monospace",
    "'Rye', serif",
    "'Roboto Slab', serif",
];
const RANSOM_PAPERS: [string, string][] = [
    ["#c0392b", "#fff"],
    ["#f6d38a", "#3a2a08"],
    ["#1e4276", "#fbf6ea"],
    ["#fbf6ea", "#1b1b1b"],
    ["#3d6b38", "#fff"],
    ["#2b2b2b", "#f6d38a"],
    ["#e8a0b0", "#4a1a28"],
    ["#7fb4e2", "#0c2a4a"],
    ["#f0e2c8", "#7a2b1f"],
    ["#d07a2a", "#fff"],
];
const RANSOM_CLIPS = [
    "polygon(3% 6%, 97% 0, 100% 92%, 0 100%)",
    "polygon(0 0, 95% 5%, 100% 100%, 6% 94%)",
    "polygon(5% 0, 100% 8%, 94% 100%, 0 90%)",
];
const VINYL_INKS = ["#e74c3c", "#f39c12", "#f1c40f", "#2ecc71", "#1abc9c", "#3498db", "#9b59b6", "#e84393"];

/** a small fixed-seed random (same letters → same look) */
const seeded = (seed: number) => {
    let s = seed % 2147483647 || 1;
    return () => (s = (s * 16807) % 2147483647) / 2147483647;
};

const NamePlate: React.FC<Props> = ({ text, style, as = "h1", className = "" }) => {
    const id = normalizeNamePlateStyle(style);
    const Tag = as;
    const chars = Array.from(text);

    // letters one by one
    if (id === "plate-ransom" || id === "plate-vinyl" || id === "plate-tiles") {
        const rand = seeded(chars.reduce((sum, ch) => sum + ch.charCodeAt(0), 7));
        let n = 0;
        const letters = chars.map((ch, i) => {
            if (ch === " ") return <span key={i} className="np-gap" aria-hidden="true" />;
            n += 1;
            if (id === "plate-ransom") {
                const [paper, ink] = RANSOM_PAPERS[Math.floor(rand() * RANSOM_PAPERS.length)];
                return (
                    <span
                        key={i}
                        className="np-ransom-letter"
                        aria-hidden="true"
                        style={{
                            background: paper,
                            color: ink,
                            fontFamily: RANSOM_FONTS[Math.floor(rand() * RANSOM_FONTS.length)],
                            fontSize: `${0.85 + rand() * 0.3}em`,
                            transform: `rotate(${(rand() * 18 - 9).toFixed(1)}deg) translateY(${Math.round(rand() * 8 - 4)}px)`,
                            clipPath: RANSOM_CLIPS[Math.floor(rand() * RANSOM_CLIPS.length)],
                        }}
                    >
                        {ch}
                    </span>
                );
            }
            if (id === "plate-vinyl") {
                return (
                    <span
                        key={i}
                        className="np-vinyl-letter"
                        aria-hidden="true"
                        style={{ color: VINYL_INKS[(n - 1) % VINYL_INKS.length], transform: `rotate(${n % 2 ? -3 : 3}deg)` }}
                    >
                        {ch}
                    </span>
                );
            }
            return (
                <span key={i} className="np-tile" aria-hidden="true">
                    {ch}
                </span>
            );
        });
        return (
            <Tag className={`name-plate ${id} ${className}`} aria-label={text}>
                <span className="np-letters">{letters}</span>
            </Tag>
        );
    }

    // one piece of lettering on its plate
    return (
        <Tag className={`name-plate ${id} ${className}`}>
            {id === "plate-brass" && <i className="np-screw" aria-hidden="true" />}
            {id === "plate-marker" && (
                <>
                    <i className="np-tape np-tape--l" aria-hidden="true" />
                    <i className="np-tape np-tape--r" aria-hidden="true" />
                </>
            )}
            {id === "plate-typewriter" && <i className="np-pin" aria-hidden="true" />}
            <span className="np-text">{text}</span>
            {id === "plate-brass" && <i className="np-screw" aria-hidden="true" />}
        </Tag>
    );
};

export default NamePlate;
