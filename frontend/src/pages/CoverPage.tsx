// ============================================================================
// CoverPage.tsx
// The notebook's cover: where you sign in ("open your notebook") or register
// ("start a new notebook"). One page serves both /login and /register, so the
// cover, logo and table never reload. The forms are pages on a tear-off pad:
// switching tears the current page off and it drops away, revealing the
// other form already underneath (it tears both ways, like a real calendar).
// ============================================================================

import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import SignInForm from "../components/cover/SignInForm";
import SignUpForm from "../components/cover/SignUpForm";
import "./CoverPage.css";

export type CoverMode = "signIn" | "signUp";

const COVER_PATHS: Record<CoverMode, string> = {
    signIn: "/login",
    signUp: "/register",
};

const modeFromPath = (pathname: string): CoverMode =>
    pathname.startsWith(COVER_PATHS.signUp) ? "signUp" : "signIn";

/** Keep in step with the cover-tear-* keyframes in CoverPage.css (rip 300 + drop 620). */
const TEAR_MS = 920;

const CoverPage = () => {
    const location = useLocation();
    const navigate = useNavigate();
    // the page on the pad always follows the URL (also back/forward buttons)
    const mode = modeFromPath(location.pathname);

    // the page being torn off, while it falls away
    const [tornMode, setTornMode] = useState<CoverMode | null>(null);
    const [email, setEmail] = useState("");
    const [notice, setNotice] = useState<string | null>(null);
    const timer = useRef<number | null>(null);

    useEffect(() => () => {
        if (timer.current !== null) window.clearTimeout(timer.current);
    }, []);

    const turnTo = (next: CoverMode) => {
        if (tornMode !== null || next === mode) return;
        setTornMode(mode); // tear off the current page…
        navigate(COVER_PATHS[next]); // …the next one is already underneath
        timer.current = window.setTimeout(() => {
            setTornMode(null);
            timer.current = null;
        }, TEAR_MS);
    };

    /** Link click → tear the page off. Ctrl/Cmd/Shift-click still opens a new tab. */
    const switchHandler = (next: CoverMode) => (event: MouseEvent<HTMLAnchorElement>) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        if (next === "signUp") setNotice(null);
        turnTo(next);
    };

    const handleRegistered = (registeredEmail: string) => {
        setEmail(registeredEmail);
        setNotice("Account created! Sign in to open your notebook.");
        turnTo("signIn");
    };

    const cardClass = (side: CoverMode) =>
        `cover-card cover-card--${side === "signIn" ? "sign-in" : "sign-up"} ruled-paper ruled-paper--measured rule-scope`;

    const renderForm = (side: CoverMode) =>
        side === "signIn" ? (
            <SignInForm
                email={email}
                onEmailChange={setEmail}
                notice={notice}
                onSwitchToSignUp={switchHandler("signUp")}
            />
        ) : (
            <SignUpForm
                email={email}
                onEmailChange={setEmail}
                onRegistered={handleRegistered}
                onSwitchToSignIn={switchHandler("signIn")}
            />
        );

    return (
        <div className="cover-page">
            <div className="cover-book-shell">
                <div className="cover-content">
                    <div className="cover-brand">
                        <img src="/logo.webp" alt="ToDoHi Logo" className="cover-brand-logo" />
                    </div>
                    <p className="cover-brand-tagline">Your notebook for tasks and planning for steady daily progress.</p>

                    <div className="cover-card-stage">
                        {/* the tear-off pad: the page in use, plus the torn page while it falls */}
                        <div className="cover-pad">
                            <div className={cardClass(mode)}>
                                {/* stays put: binding + the top strip of the page, perforated along its bottom */}
                                <span className="cover-pad-stub" aria-hidden="true" />
                                <span className="cover-pad-binding" aria-hidden="true" />
                                {renderForm(mode)}
                            </div>
                            {tornMode !== null && (
                                <div className={`${cardClass(tornMode)} is-tearing`} aria-hidden="true" inert>
                                    {renderForm(tornMode)}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CoverPage;
