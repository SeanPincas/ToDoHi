// ============================================================================
// PinOptionModal.tsx: the Pin Option Modal: the Memo Board's Add button opens
// this flash card to pick what to pin: a memo, a list, an image, a polaroid
// or a sticker. Each tile has a small drawing of its kind. Kinds not built
// yet carry a "Soon" stamp and can't be picked.
// ============================================================================
import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";

import { Icons } from "../../styles/iconLibrary";
import type { MemoKind } from "../../api/memoApi";
import "./PinOptionModal.css";

interface Props {
    open: boolean;
    onClose: () => void;
    onPick: (kind: MemoKind) => void;
    /** kinds that can be made today (the rest show "Soon") */
    available?: MemoKind[];
}

const KINDS: { kind: MemoKind; name: string; blurb: string }[] = [
    { kind: "memo", name: "Memo", blurb: "A note with a title" },
    { kind: "list", name: "List", blurb: "Bullet points on a page" },
    { kind: "image", name: "Image", blurb: "A picture, pinned up" },
    { kind: "polaroid", name: "Polaroid", blurb: "A photo with a caption" },
    { kind: "sticker", name: "Sticker", blurb: "A PNG with a white edge" },
];

/** the small drawing on each tile */
const KindArt: React.FC<{ kind: MemoKind }> = ({ kind }) => (
    <span className={`pin-art pin-art--${kind}`} aria-hidden="true">
        {kind === "memo" && (
            <span className="pin-art-memo">
                <i className="pin-art-pin" />
                <b />
                <b />
                <b />
            </span>
        )}
        {kind === "list" && (
            <span className="pin-art-list">
                <i className="pin-art-pin" />
                <b />
                <b />
                <b />
                <b />
            </span>
        )}
        {kind === "image" && (
            <span className="pin-art-image">
                <i className="pin-art-pin" />
                <span className="pin-art-scene" />
            </span>
        )}
        {kind === "polaroid" && (
            <span className="pin-art-polaroid">
                <span className="pin-art-scene" />
                <b />
            </span>
        )}
        {kind === "sticker" && (
            <span className="pin-art-sticker">
                <svg viewBox="0 0 48 48">
                    <path d="M24 4l5.9 12.6 13.6 1.6-10 9.4 2.7 13.5L24 34.4 11.8 41.1l2.7-13.5-10-9.4 13.6-1.6z" />
                </svg>
            </span>
        )}
    </span>
);

const PinOptionModal: React.FC<Props> = ({ open, onClose, onPick, available = ["memo"] }) => {
    const firstRef = useRef<HTMLButtonElement | null>(null);

    // focus the first tile; Escape closes
    useEffect(() => {
        if (!open) return;
        firstRef.current?.focus();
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
        <div className="pin-option-overlay" onMouseDown={onClose}>
            <div
                className="flash-card flash-card--ruled pin-option-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="pin-option-title"
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="pin-option-title" className="flash-card-title">
                        <Icons.Add aria-hidden="true" />
                        <span>Pin Option</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon flash-card-close"
                        onClick={onClose}
                        aria-label="Close"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <p className="pin-option-lead">What do you want to pin on your board?</p>

                <div className="pin-option-grid">
                    {KINDS.map(({ kind, name, blurb }, i) => {
                        const ready = available.includes(kind);
                        return (
                            <button
                                key={kind}
                                ref={i === 0 ? firstRef : undefined}
                                type="button"
                                className={`pin-option-tile ${ready ? "" : "is-soon"}`}
                                onClick={() => ready && onPick(kind)}
                                aria-disabled={!ready}
                                aria-describedby={`pin-kind-${kind}`}
                            >
                                <KindArt kind={kind} />
                                <span className="pin-option-name">{name}</span>
                                <small id={`pin-kind-${kind}`} className="pin-option-blurb">
                                    {ready ? blurb : `${blurb} · coming soon`}
                                </small>
                                {!ready && (
                                    <span className="pin-option-soon" aria-hidden="true">
                                        Soon
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>,
        document.body
    );
};

export default PinOptionModal;
