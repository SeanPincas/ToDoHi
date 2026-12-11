// ============================================================================
// SignInForm.tsx
// Cover page, sign-in side: "open your notebook".
// ============================================================================

import { useState } from "react";
import type { FormEvent, MouseEvent } from "react";
import { Link } from "react-router-dom";
import { useAuthContext } from "../../context/AuthContext";
import { Icons } from "../../styles/iconLibrary";
import CoverLegalLinks from "./CoverLegalLinks";
import GuestEntry from "./GuestEntry";

interface SignInFormProps {
    email: string;
    onEmailChange: (email: string) => void;
    /** Shown above the form, e.g. after an account was just created. */
    notice: string | null;
    onSwitchToSignUp: (event: MouseEvent<HTMLAnchorElement>) => void;
}

const SignInForm = ({ email, onEmailChange, notice, onSwitchToSignUp }: SignInFormProps) => {
    const { login } = useAuthContext();

    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        setError(null);

        if (!email.trim() || !password.trim()) {
            setError("Please enter email and password.");
            return;
        }

        setBusy(true);

        try {
            await login(email.trim(), password.trim());
        } catch (err: unknown) {
            const message =
                (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
            setError(message || "Login failed");
        } finally {
            setBusy(false);
        }
    };

    return (
        <form className="cover-form-body" onSubmit={handleSubmit}>
            {/* row 1: title · next row(s): subtitle, or a message in its place
                (no extra row, so the form never grows: context/ui-paper-spacing-rules.md) */}
            <h2 className="type-display type-center">Welcome Back</h2>
            {error ? (
                <p className="field-message field-message--danger" role="alert">{error}</p>
            ) : notice ? (
                <p className="field-message field-message--success" role="status">{notice}</p>
            ) : (
                <p className="type-note type-center type-balance">Open your planner and continue where you left off.</p>
            )}

            {/* each field: label row + two-row control slot */}
            <div className="field">
                <label className="field-label" htmlFor="cover-signin-email">Email</label>
                <div className="field-control">
                    <Icons.User className="field-icon" aria-hidden="true" />
                    <input
                        id="cover-signin-email"
                        className="field-input"
                        value={email}
                        type="email"
                        autoComplete="email"
                        placeholder="user@example.com"
                        onChange={(event) => onEmailChange(event.target.value)}
                    />
                </div>
            </div>

            <div className="field">
                <label className="field-label" htmlFor="cover-signin-password">Password</label>
                <div className="field-control">
                    <Icons.Lock className="field-icon" aria-hidden="true" />
                    <input
                        id="cover-signin-password"
                        className="field-input"
                        type={showPassword ? "text" : "password"}
                        autoComplete="current-password"
                        placeholder="Enter your password"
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
                <span>{busy ? "Signing in..." : "Sign In"}</span>
            </button>
            <GuestEntry />

            <p className="type-note type-center">
                Don't have an account?{" "}
                <Link to="/register" className="type-link" onClick={onSwitchToSignUp}>
                    Register
                </Link>
            </p>
            <CoverLegalLinks />
        </form>
    );
};

export default SignInForm;
