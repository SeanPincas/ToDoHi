// ============================================================================
// GuestEntry.tsx
// "Try as Guest": a leather button under the main button on both cover
// forms (same style as Sign In / Register, tan leather). Opens a temporary guest notebook (its own account, pre-filled
// with today's sample tasks, memos and schedule; deleted after 24 hours).
// A failure message takes the button's two-row slot, so the form never grows.
// ============================================================================

import { useState } from "react";
import { useAuthContext } from "../../context/AuthContext";
import { Icons } from "../../styles/iconLibrary";

const GuestEntry = () => {
    const { loginAsGuest } = useAuthContext();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const openGuestNotebook = async () => {
        setError(null);
        setBusy(true);
        try {
            await loginAsGuest();
        } catch (err: unknown) {
            const message =
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
            setError(message || "Couldn't open a guest notebook. Try again.");
            setBusy(false);
        }
    };

    if (error) {
        // message row + an empty row = the button's two-row slot
        return (
            <>
                <p className="field-message field-message--danger" role="alert">
                    {error}
                </p>
                <span className="rule-gap" aria-hidden="true" />
            </>
        );
    }

    return (
        <button type="button" className="btn btn--secondary btn--block" onClick={openGuestNotebook} disabled={busy}>
            <Icons.Notebook aria-hidden="true" />
            <span>{busy ? "Opening a guest notebook..." : "Try as Guest"}</span>
        </button>
    );
};

export default GuestEntry;
