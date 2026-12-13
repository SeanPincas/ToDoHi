// ============================================================================
// ChangePasswordModal.tsx: Change Password on a flash card (the small-modal
// standard in design-system/modals.css), opened from User Settings. Three
// standard password fields with show/hide, live checks (8–16 characters, the
// two new ones match, not the same as now), errors inline.
// ============================================================================
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Icons } from "../../../styles/iconLibrary";
import { changeUserPassword } from "../../../api/userApi";

import "./ChangePasswordModal.css";

interface Props {
    onClose: () => void;
    onSuccess?: (message: string) => void;
}

const MIN = 8;
const MAX = 16; // the server's rule (userController.changePassword)

interface PasswordFieldProps {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    autoComplete: string;
    invalid?: boolean;
    inputRef?: React.Ref<HTMLInputElement>;
}

/** One standard password field with its show/hide eye. */
const PasswordField: React.FC<PasswordFieldProps> = ({ id, label, value, onChange, autoComplete, invalid, inputRef }) => {
    const [shown, setShown] = useState(false);
    return (
        <div className="field">
            <label className="field-label" htmlFor={id}>{label}</label>
            <div className={`field-control ${invalid ? "is-invalid" : ""}`}>
                <Icons.Lock className="field-icon" aria-hidden="true" />
                <input
                    ref={inputRef}
                    id={id}
                    type={shown ? "text" : "password"}
                    className="field-input"
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    autoComplete={autoComplete}
                    maxLength={64}
                    aria-invalid={invalid || undefined}
                />
                <button
                    type="button"
                    className="field-adornment"
                    onClick={() => setShown((v) => !v)}
                    aria-label={shown ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`}
                    aria-pressed={shown}
                >
                    {shown ? <Icons.HidePassword aria-hidden="true" /> : <Icons.ShowPassword aria-hidden="true" />}
                </button>
            </div>
        </div>
    );
};

const ChangePasswordModal = ({ onClose, onSuccess }: Props) => {
    const [currentPassword, setCurrentPassword] = useState("");
    const [newPassword, setNewPassword] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [error, setError] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const firstRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        firstRef.current?.focus();
    }, []);

    // Escape closes this card (not Settings underneath)
    useEffect(() => {
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (!isSaving) onClose();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [isSaving, onClose]);

    // live checks on the new password
    const lengthOk = newPassword.length >= MIN && newPassword.length <= MAX;
    const differs = newPassword.length > 0 && newPassword !== currentPassword;
    const matches = confirmPassword.length > 0 && confirmPassword === newPassword;
    const canSave = currentPassword.length > 0 && lengthOk && differs && matches && !isSaving;

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        setError("");
        if (!currentPassword || !newPassword || !confirmPassword) return setError("Fill in all three fields.");
        if (!lengthOk) return setError(`The new password needs ${MIN}–${MAX} characters.`);
        if (!differs) return setError("The new password must differ from the current one.");
        if (!matches) return setError("The two new passwords don't match.");

        setIsSaving(true);
        try {
            await changeUserPassword({ currentPassword, newPassword });
            onSuccess?.("Password updated.");
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : "Couldn't change the password. Try again.");
            setIsSaving(false);
        }
    };

    const check = (ok: boolean, text: string, show: boolean) => (
        <li className={`change-password-check ${show ? (ok ? "is-ok" : "is-bad") : ""}`}>
            {show && ok ? <Icons.Confirm aria-hidden="true" /> : <span className="change-password-dot" aria-hidden="true" />}
            <span>{text}</span>
        </li>
    );

    return createPortal(
        <div className="change-password-overlay" onMouseDown={() => !isSaving && onClose()}>
            <form
                className="flash-card flash-card--ruled change-password-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="change-password-title"
                onMouseDown={(event) => event.stopPropagation()}
                onSubmit={handleSubmit}
                noValidate
            >
                <header className="flash-card-head">
                    <h3 id="change-password-title" className="flash-card-title">
                        <Icons.Lock aria-hidden="true" />
                        <span>Change Password</span>
                    </h3>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon flash-card-close"
                        onClick={onClose}
                        disabled={isSaving}
                        aria-label="Close"
                        data-tooltip="Close"
                    >
                        <Icons.Close />
                    </button>
                </header>

                <PasswordField
                    id="change-password-current"
                    label="Current password"
                    value={currentPassword}
                    onChange={(v) => { setCurrentPassword(v); setError(""); }}
                    autoComplete="current-password"
                    inputRef={firstRef}
                />
                <PasswordField
                    id="change-password-new"
                    label="New password"
                    value={newPassword}
                    onChange={(v) => { setNewPassword(v); setError(""); }}
                    autoComplete="new-password"
                    invalid={newPassword.length > 0 && (!lengthOk || !differs)}
                />
                <PasswordField
                    id="change-password-confirm"
                    label="Confirm new password"
                    value={confirmPassword}
                    onChange={(v) => { setConfirmPassword(v); setError(""); }}
                    autoComplete="new-password"
                    invalid={confirmPassword.length > 0 && !matches}
                />

                {/* live checks: grey until typed, then green or red */}
                <ul className="change-password-checks" aria-live="polite">
                    {check(lengthOk, `${MIN}–${MAX} characters`, newPassword.length > 0)}
                    {check(differs, "Different from the current one", newPassword.length > 0 && currentPassword.length > 0)}
                    {check(matches, "Both new passwords match", confirmPassword.length > 0)}
                </ul>

                {error && (
                    <p className="field-message field-message--danger change-password-error" role="alert">
                        {error}
                    </p>
                )}

                <div className="flash-card-foot">
                    <button type="button" className="btn btn--ghost" onClick={onClose} disabled={isSaving}>
                        <span>Cancel</span>
                    </button>
                    <button type="submit" className="btn btn--primary" disabled={!canSave}>
                        <Icons.Confirm aria-hidden="true" />
                        <span>{isSaving ? "Saving..." : "Save password"}</span>
                    </button>
                </div>
            </form>
        </div>,
        document.body
    );
};

export default ChangePasswordModal;
