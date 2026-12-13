// ============================================================================
// GuideButton.tsx: the small round "?" beside anything that needs explaining.
// Opens that Guide (guides.tsx) in the GuideModal.
//   <GuideButton guide="reset-hour" />
// (The round "i" .field-hint is for a one-line tooltip; "?" opens a guide.)
// ============================================================================
import React, { useState } from "react";

import { Icons } from "../../../styles/iconLibrary";
import GuideModal from "./GuideModal";
import { GUIDES, type GuideKey } from "./guides";
import "./Guide.css";

interface Props {
    guide: GuideKey;
    className?: string;
}

const GuideButton: React.FC<Props> = ({ guide, className = "" }) => {
    const [open, setOpen] = useState(false);
    const label = GUIDES[guide].title;

    return (
        <>
            <button
                type="button"
                className={`guide-btn ${className}`}
                onClick={(event) => {
                    event.stopPropagation(); // never toggles the dropdown or row it sits in
                    setOpen(true);
                }}
                aria-label={label}
                aria-haspopup="dialog"
                data-tooltip={label}
            >
                <Icons.Question aria-hidden="true" />
            </button>
            <GuideModal guide={open ? guide : null} onClose={() => setOpen(false)} />
        </>
    );
};

export default GuideButton;
