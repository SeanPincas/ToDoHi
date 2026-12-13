// ============================================================================
// LogoutConfirmModal.tsx: "Log out?" on a flash card (the small-modal
// standard in design-system/modals.css). Opened by every Log out button
// (the bookmark, the closed rail, the phone menu). Cancel / Esc / a click
// outside keeps you in; Log out signs you out.
// ============================================================================
import React, { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useAuthContext } from "../../../context/AuthContext";
import { Icons } from "../../../styles/iconLibrary";
import "./LogoutConfirmModal.css";

interface Props {
    open: boolean;
    onClose: () => void;
}

const LogoutConfirmModal: React.FC<Props> = ({ open, onClose }) => {
    const { logout, user } = useAuthContext();
    const cancelRef = useRef<HTMLButtonElement | null>(null);

    // Cancel is focused first (the safe choice); Escape cancels
    useEffect(() => {
        if (!open) return;
        cancelRef.current?.focus();
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            onClose();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [open, onClose]);

    if (!open) return null;

    const name = user?.isGuest ? "Guest" : user?.username;

    return createPortal(
        <div className="logout-confirm-overlay" onMouseDown={onClose}>
            <div
                className="flash-card flash-card--ruled flash-card--danger logout-confirm-card"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="logout-confirm-title"
                aria-describedby="logout-confirm-message"
                onMouseDown={(e) => e.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="logout-confirm-title" className="flash-card-title">
                        <Icons.Off aria-hidden="true" />
                        <span>Log out?</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon flash-card-close"
                        onClick={onClose}
                        aria-label="Stay logged in"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <p id="logout-confirm-message" className="logout-confirm-message">
                    {name ? (
                        <>
                            You're signed in as <b>{name}</b>. You'll need to sign in again to open your notebook.
                        </>
                    ) : (
                        <>You'll need to sign in again to open your notebook.</>
                    )}
                </p>

                <div className="flash-card-foot">
                    <button ref={cancelRef} type="button" className="btn btn--ghost" onClick={onClose}>
                        <span>Cancel</span>
                    </button>
                    <button
                        type="button"
                        className="btn btn--danger"
                        onClick={() => {
                            onClose();
                            logout();
                        }}
                    >
                        <Icons.Off aria-hidden="true" />
                        <span>Log out</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default LogoutConfirmModal;
