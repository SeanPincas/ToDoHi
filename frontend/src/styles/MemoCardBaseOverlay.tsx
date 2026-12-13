// ============================================================================
// MemoCardBaseOverlay.tsx: a memo as it hangs on the cork board (design B).
// A glossy push pin holds a slightly tilted sheet with a curled corner; the
// footer says the memo's category and the day it was made.
//
// Layout contract (DraggableMemoItem measures it): .memo-card-overlay is an
// untilted box of the card's size, and .memo-pin is its direct child, not
// tilted. Only .memo-sheet turns, around the pin, so the pin never moves.
// ============================================================================

import "./MemoCardBaseOverlay.css";
import type { CSSProperties, ReactNode } from "react";
import type { MemoListItem } from "../api/memoApi";
import { useOutlinedSticker } from "../hooks/useOutlinedSticker";

interface MemoCardBaseOverlayProps {
    title: string;
    content?: string;
    /** a List: its rows, drawn as bullets on a torn notebook page */
    listItems?: MemoListItem[];
    /** an Image: the picture (full URL) and its width ÷ height */
    imageSrc?: string;
    imageAspect?: number;
    /** how a picture hangs: a photo print, a polaroid (caption = title), a sticker */
    pictureKind?: "image" | "polaroid" | "sticker";
    /** a polaroid's marker colour */
    captionColor?: string;
    categoryIcon?: ReactNode;
    categoryLabel?: string;
    /** ISO date the memo was made; shown in the footer */
    createdAt?: string;
    /** seeds the memo's small tilt (the memo id), so it is always the same */
    tiltSeed?: string;
    containerColor: string;
    pinColor: string;
    isActive?: boolean;
    isAtEdge?: boolean;
    isDeleteSelected?: boolean;
    scrollableContent?: boolean;
}

/** a tilt between −2.4° and 2.4° from a string */
const tiltFor = (seed?: string) => {
    if (!seed) return 0;
    let h = 0;
    for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) | 0;
    return ((Math.abs(h) % 49) - 24) / 10;
};

const formatDay = (iso?: string) => {
    if (!iso) return "";
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString([], { month: "short", day: "numeric" });
};

const MemoCardBaseOverlay: React.FC<MemoCardBaseOverlayProps> = ({
    title,
    content,
    listItems,
    imageSrc,
    imageAspect = 1,
    pictureKind = "image",
    captionColor,
    categoryIcon,
    categoryLabel,
    createdAt,
    tiltSeed,
    containerColor,
    pinColor,
    isActive = false,
    isAtEdge = false,
    isDeleteSelected = false,
    scrollableContent = false,
}) => {
    const resolvedContent = content || "No content";
    const shouldMarqueeTitle = title.trim().length > 18;
    const day = formatDay(createdAt);
    const hasFooter = Boolean(categoryLabel || day);

    const isList = Array.isArray(listItems);
    const isImage = Boolean(imageSrc);
    // a sticker shows on its even white border (worked out once, then cached)
    const outlinedSticker = useOutlinedSticker(imageSrc, pictureKind === "sticker");
    const classes = [
        "memo-card-overlay",
        isList ? "memo-card-overlay--list" : "",
        isImage ? `memo-card-overlay--image memo-card-overlay--${pictureKind}` : "",
        isActive ? "active" : "",
        isDeleteSelected ? "delete-selected" : "",
        isAtEdge ? "edge-warning" : "",
    ]
        .filter(Boolean)
        .join(" ");

    return (
        <div
            className={classes}
            style={
                {
                    "--memo-paper": containerColor,
                    "--memo-pin": pinColor,
                    "--memo-tilt": `${tiltFor(tiltSeed)}deg`,
                    "--img-aspect": imageAspect,
                    // a polaroid: frame = 7% top + photo (86% wide) + 26% strip, by width
                    "--polaroid-aspect": 1 / (0.07 + 0.86 / (imageAspect || 1) + 0.26),
                    "--marker": captionColor,
                } as CSSProperties
            }
        >
            {/* ---------------- THE SHEET (tilts around the pin) ---------------- */}
            {isImage ? (
                /* ---------------- AN IMAGE: a pinned photo print ---------------- */
                <div className={`memo-sheet memo-sheet--photo memo-sheet--${pictureKind}`}>
                    <img
                        className={`memo-photo ${pictureKind === "sticker" && !outlinedSticker ? "is-outline-pending" : ""}`}
                        src={outlinedSticker ?? imageSrc}
                        alt={title || "Pinned picture"}
                        draggable={false}
                        loading="lazy"
                    />
                    {pictureKind === "polaroid" && <span className="memo-polaroid-caption">{title}</span>}
                </div>
            ) : (
                <div className="memo-sheet">
                    <div className={`memo-card-paper ${scrollableContent ? "scrollable" : ""}`}>
                        <div className="memo-header">
                            <div className={`memo-title-wrap ${shouldMarqueeTitle ? "marquee" : ""}`}>
                                <h4 className="memo-title">{title}</h4>
                            </div>
                            {categoryIcon && (
                                <span className={`memo-category ${hasFooter ? "has-footer" : ""}`}>{categoryIcon}</span>
                            )}
                        </div>
                        {isList ? (
                            <ul className="memo-list-rows">
                                {listItems.length ? (
                                    listItems.map((row, i) => (
                                        <li key={i} className={row.done ? "is-done" : ""}>
                                            {row.text}
                                        </li>
                                    ))
                                ) : (
                                    <li>No rows yet</li>
                                )}
                            </ul>
                        ) : (
                            <p className={`memo-content ${scrollableContent ? "scrollable" : ""}`}>{resolvedContent}</p>
                        )}

                        {hasFooter && (
                            <footer className="memo-footer">
                                <span className="memo-footer-category">
                                    {categoryIcon}
                                    {categoryLabel && <span>{categoryLabel}</span>}
                                </span>
                                {day && <span className="memo-footer-day">{day}</span>}
                            </footer>
                        )}
                    </div>
                </div>
            )}

            {/* picked for deleting: a ticked ring */}
            {isDeleteSelected && (
                <span className="memo-delete-tick" aria-hidden="true">
                    <svg viewBox="0 0 24 24">
                        <path d="M5 12.5l4.2 4.2L19 7" />
                    </svg>
                </span>
            )}

            {/* ---------------- PIN (not tilted) ---------------- */}
            <div className="memo-pin" />
        </div>
    );
};

export default MemoCardBaseOverlay;
