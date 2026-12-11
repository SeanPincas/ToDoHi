// ============================================================================
// SignUpForm.tsx
// Cover page, register side: "start a new notebook".
// ============================================================================

import { useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { Link } from "react-router-dom";
import { useAuthContext } from "../../context/AuthContext";
import { Icons } from "../../styles/iconLibrary";
import { USERNAME_MAX_LENGTH, validateUsername } from "../../utils/usernameValidation";
import CoverLegalLinks from "./CoverLegalLinks";
import GuestEntry from "./GuestEntry";

interface SignUpFormProps {
    email: string;
    onEmailChange: (email: string) => void;
    /** Called after the account is created; the cover turns back to sign-in. */
    onRegistered: (email: string) => void;
    onSwitchToSignIn: (event: MouseEvent<HTMLAnchorElement>) => void;
}

const SignUpForm = ({ email, onEmailChange, onRegistered, onSwitchToSignIn }: SignUpFormProps) => {
    const { register } = useAuthContext();

    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setError("");

        if (!username.trim() || !email.trim() || !password.trim()) {
            setError("All fields are required.");
            return;
        }

        const usernameValidation = validateUsername(username);
        if (!usernameValidation.valid) {
            setError(usernameValidation.message);
            return;
        }

        const normalizedUsername = usernameValidation.normalized;
        if (!normalizedUsername) {
            setError("Username is required.");
            return;
        }

        if (password.trim().length < 8) {
            setError("Password must be at least 8 characters.");
            return;
        }

        setBusy(true);

        try {
            await register(normalizedUsername, email.trim(), password.trim());
            onRegistered(email.trim());
        } catch (err: unknown) {
            const message =
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
            setError(message || "Registration failed. Please try again.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <form className="cover-form-body" onSubmit={handleSubmit}>
            {/* row 1: title · next row(s): subtitle, or the error in its place
                (no extra row, so the form never grows: context/ui-paper-spacing-rules.md) */}
            <h2 className="type-display type-center">Create Account</h2>
            {error ? (
                <p className="field-message field-message--danger" role="alert">{error}</p>
            ) : (
                <p className="type-note type-center type-balance">Start your notebook with a fresh page and a clear routine.</p>
            )}

            {/* each field: label row + two-row control slot */}
            <div className="field">
                <label className="field-label" htmlFor="cover-signup-username">Username</label>
                <div className="field-control">
                    <Icons.User className="field-icon" aria-hidden="true" />
                    <input
                        id="cover-signup-username"
                        type="text"
                        className="field-input"
                        autoComplete="username"
                        placeholder="Username"
                        value={username}
                        onChange={(event) => setUsername(event.target.value)}
                        maxLength={USERNAME_MAX_LENGTH}
                    />
                </div>
            </div>

            <div className="field">
                <label className="field-label" htmlFor="cover-signup-email">Email</label>
                <div className="field-control">
                    <Icons.User className="field-icon" aria-hidden="true" />
                    <input
                        id="cover-signup-email"
                        type="email"
                        className="field-input"
                        autoComplete="email"
                        placeholder="email@example.com"
                        value={email}
                        onChange={(event) => onEmailChange(event.target.value)}
                    />
                </div>
            </div>

            <div className="field">
                <label className="field-label" htmlFor="cover-signup-password">Password</label>
                <div className="field-control">
                    <Icons.Lock className="field-icon" aria-hidden="true" />
                    <input
                        id="cover-signup-password"
                        type={showPassword ? "text" : "password"}
                        className="field-input"
                        autoComplete="new-password"
                        placeholder="8-16 characters"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                    />
                    <button
                        type="button"
                        className="field-adornment"
                        aria-label={showPassword ? "Hide password" : "Show password"}
                        onClick={() => setShowPassword((prev) => !prev)}
                    >
                        {showPassword ? <Icons.HidePassword /> : <Icons.ShowPassword />}
                    </button>
                </div>
            </div>

            <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
                <Icons.Add aria-hidden="true" />
                <span>{busy ? "Creating..." : "Register"}</span>
            </button>
            <GuestEntry />

            <p className="type-note type-center">
                Already have an account?{" "}
                <Link to="/login" className="type-link" onClick={onSwitchToSignIn}>
                    Login
                </Link>
            </p>
            <CoverLegalLinks />
        </form>
    );
};

export default SignUpForm;
