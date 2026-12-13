// ============================================================================
// BoardStyleCard.tsx: "Board style" on a flash card, opened from the Memo
// Board header. Three picks: how the name is lettered (10 name plates), the
// frame wood (10) and the wallpaper behind the board (paper washes + pictures).
// Picks only change the card's draft; nothing on the board changes until
// Save. Close, Escape or a click outside discards the draft.
// ============================================================================
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { Icons } from "../../styles/iconLibrary";
import NamePlate from "./NamePlate";
import { NAME_PLATE_STYLES, normalizeNamePlateStyle } from "../../utils/namePlateStyles";
import { FRAME_STYLE_LABELS, FRAME_STYLE_OPTIONS, loadFrameStyleAsset, normalizeFrameStyle } from "../../utils/frameStyles";
import { WALLPAPER_STYLE_LABELS, WALLPAPER_STYLE_OPTIONS, getWallpaperTheme } from "../../utils/wallpaperStyles";
import "./BoardStyleCard.css";

export type BoardStyleField = "namePlateStyle" | "frameStyle" | "wallpaperStyle";

interface Props {
    open: boolean;
    onClose: () => void;
    plateStyle?: string;
    frameStyle?: string;
    wallpaperStyle?: string;
    /** saves the changed picks (only called with what differs); resolves when saved */
    onSave: (changes: Partial<Record<BoardStyleField, string>>) => Promise<void>;
    /** dark mode has its own board (blackboard, chalk plate): these picks show in light mode */
    isDark?: boolean;
}

/** a wallpaper's look as a small swatch (its first layers, its base colour) */
const wallpaperSwatch = (id: string): React.CSSProperties => {
    const theme = getWallpaperTheme(id);
    const layers = theme.pageLayers.slice(0, 4);
    return {
        backgroundColor: theme.pageBase,
        backgroundImage: layers.join(", "),
        backgroundSize: layers.map((_, i) => theme.pageSizes?.[i] ?? "cover").join(", "),
        backgroundPosition: "center",
        backgroundRepeat: layers.map((_, i) => theme.pageRepeats?.[i] ?? "no-repeat").join(", "),
    };
};

const BoardStyleCard: React.FC<Props> = ({ open, onClose, plateStyle, frameStyle, wallpaperStyle, onSave, isDark = false }) => {
    const [frameImages, setFrameImages] = useState<Record<string, string>>({});
    const saved = {
        namePlateStyle: normalizeNamePlateStyle(plateStyle),
        frameStyle: normalizeFrameStyle(frameStyle),
        wallpaperStyle: wallpaperStyle ?? "",
    };

    // the picks so far: start from what's saved each time the card opens
    const [draft, setDraft] = useState(saved);
    const [saving, setSaving] = useState(false);
    useEffect(() => {
        if (open) {
            setDraft(saved);
            setSaving(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    const plate = draft.namePlateStyle;
    const frame = draft.frameStyle;
    const pick = (field: BoardStyleField, value: string) => setDraft((d) => ({ ...d, [field]: value }));

    const changes = (Object.keys(draft) as BoardStyleField[]).reduce<Partial<Record<BoardStyleField, string>>>((acc, field) => {
        if (draft[field] && draft[field] !== saved[field]) acc[field] = draft[field];
        return acc;
    }, {});
    const dirty = Object.keys(changes).length > 0;

    const save = async () => {
        if (!dirty || saving) return;
        setSaving(true);
        try {
            await onSave(changes);
            onClose();
        } catch {
            setSaving(false); // the page has said what went wrong; the draft stays
        }
    };

    // the frame woods' pictures, for their swatches
    useEffect(() => {
        if (!open || Object.keys(frameImages).length) return;
        let alive = true;
        Promise.all(FRAME_STYLE_OPTIONS.map(async (id) => [id, await loadFrameStyleAsset(id)] as const))
            .then((pairs) => alive && setFrameImages(Object.fromEntries(pairs)))
            .catch((err) => console.warn("[BoardStyleCard] Frame preview images failed to load:", err));
        return () => {
            alive = false;
        };
    }, [open, frameImages]);

    // Escape closes the card
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            onClose();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [open, onClose]);

    if (!open) return null;

    return createPortal(
        <div className="board-style-overlay" onMouseDown={() => !saving && onClose()}>
            <div
                className="flash-card flash-card--ruled board-style-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="board-style-title"
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="board-style-title" className="flash-card-title">
                        <Icons.Palette aria-hidden="true" />
                        <span>Board style</span>
                    </h3>
                    <button type="button" className="btn btn--secondary btn--icon flash-card-close" onClick={onClose} aria-label="Close" data-tooltip="Close">
                        <Icons.Close />
                    </button>
                </header>

                {isDark && (
                    <p className="board-style-dark-note" role="note">
                        Dark mode has its own board: a blackboard in a dark wood frame with a chalk name plate.
                        What you pick here shows in light mode.
                    </p>
                )}

                {/* NAME PLATE */}
                <section className="board-style-section" aria-labelledby="board-style-plate">
                    <h4 id="board-style-plate" className="field-label">Name plate</h4>
                    <div className="board-style-plates" role="radiogroup" aria-labelledby="board-style-plate">
                        {NAME_PLATE_STYLES.map((s) => (
                            <button
                                key={s.id}
                                type="button"
                                role="radio"
                                aria-checked={plate === s.id}
                                className={`board-style-plate ${plate === s.id ? "is-on" : ""}`}
                                onClick={() => pick("namePlateStyle", s.id)}
                                data-tooltip={s.name}
                            >
                                <NamePlate text="Memo" style={s.id} as="div" className="board-style-plate-sample" />
                                <small>{s.name}</small>
                            </button>
                        ))}
                    </div>
                </section>

                {/* FRAME */}
                <section className="board-style-section" aria-labelledby="board-style-frame">
                    <h4 id="board-style-frame" className="field-label">Frame</h4>
                    <div className="board-style-swatches" role="radiogroup" aria-labelledby="board-style-frame">
                        {FRAME_STYLE_OPTIONS.map((id) => (
                            <button
                                key={id}
                                type="button"
                                role="radio"
                                aria-checked={frame === id}
                                aria-label={FRAME_STYLE_LABELS[id]}
                                data-tooltip={FRAME_STYLE_LABELS[id]}
                                className={`board-style-frame ${frame === id ? "is-on" : ""}`}
                                style={frameImages[id] ? { backgroundImage: `url("${frameImages[id]}")` } : undefined}
                                onClick={() => pick("frameStyle", id)}
                            >
                                <span className="board-style-frame-cork" aria-hidden="true" />
                            </button>
                        ))}
                    </div>
                </section>

                {/* WALLPAPER */}
                <section className="board-style-section" aria-labelledby="board-style-wall">
                    <h4 id="board-style-wall" className="field-label">Wallpaper</h4>
                    <div className="board-style-swatches board-style-walls" role="radiogroup" aria-labelledby="board-style-wall">
                        {WALLPAPER_STYLE_OPTIONS.map((id) => (
                            <button
                                key={id}
                                type="button"
                                role="radio"
                                aria-checked={draft.wallpaperStyle === id}
                                aria-label={WALLPAPER_STYLE_LABELS[id]}
                                data-tooltip={WALLPAPER_STYLE_LABELS[id]}
                                className={`board-style-wall ${draft.wallpaperStyle === id ? "is-on" : ""}`}
                                style={wallpaperSwatch(id)}
                                onClick={() => pick("wallpaperStyle", id)}
                            />
                        ))}
                    </div>
                </section>

                <div className="flash-card-foot">
                    <button type="button" className="btn btn--ghost" onClick={onClose} disabled={saving}>
                        Cancel
                    </button>
                    <button type="button" className="btn btn--primary" onClick={save} disabled={!dirty || saving}>
                        <Icons.Confirm aria-hidden="true" />
                        <span>{saving ? "Saving…" : "Save"}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default BoardStyleCard;
