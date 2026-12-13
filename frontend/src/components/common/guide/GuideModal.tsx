// ============================================================================
// GuideModal.tsx: one Guide (guides.tsx) on a flash card, the small-modal
// standard: title, a one-line intro, the points on ruled lines, an example,
// a note, and "Got it". Opened by GuideButton; Escape or a click outside
// closes it (and only it, never the modal underneath).
// ============================================================================
import React, { useEffect } from "react";
import { createPortal } from "react-dom";

import { Icons } from "../../../styles/iconLibrary";
import { GUIDES, type GuideKey } from "./guides";
import "./Guide.css";

interface Props {
    guide: GuideKey | null;
    onClose: () => void;
}

const GuideModal: React.FC<Props> = ({ guide, onClose }) => {
    useEffect(() => {
        if (!guide) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            onClose();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [guide, onClose]);

    if (!guide) return null;
    const content = GUIDES[guide];
    const titleId = `guide-${guide}-title`;

    return createPortal(
        <div
            className="guide-overlay"
            onMouseDown={(event) => {
                event.stopPropagation(); // the modal underneath stays open
                onClose();
            }}
        >
            <div
                className="flash-card flash-card--ruled guide-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id={titleId} className="flash-card-title">
                        <Icons.Info aria-hidden="true" />
                        <span>{content.title}</span>
                    </h3>
                    <button type="button" className="btn btn--secondary btn--icon flash-card-close" onClick={onClose} aria-label="Close" data-tooltip="Close">
                        <Icons.Close />
                    </button>
                </header>

                <p className="guide-intro">{content.intro}</p>

                <ul className="guide-points">
                    {content.points.map((point, i) => (
                        <li key={i}>{point}</li>
                    ))}
                </ul>

                {"example" in content && content.example && (
                    <div className="guide-example">
                        <span className="guide-example-tag">Example</span>
                        {content.example}
                    </div>
                )}

                {"note" in content && content.note && <p className="guide-note">{content.note}</p>}

                <div className="flash-card-foot">
                    <span />
                    <button type="button" className="btn btn--primary" onClick={onClose} autoFocus>
                        <Icons.Confirm aria-hidden="true" />
                        <span>Got it</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default GuideModal;
