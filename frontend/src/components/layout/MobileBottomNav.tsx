import React, { useEffect, useRef, useState } from "react";
import "./MobileBottomNav.css";

import LogoutConfirmModal from "../common/modals/LogoutConfirmModal";
import UserSettingsModal from "../common/modals/UserSettingsModal";
import { Icons } from "../../styles/iconLibrary";

/**
 * The phone tab bar (dashboard + memo board): Sidebar · Memo · Todo · Planner · More.
 * The green patch follows `active`, the page the reader is on right now.
 *
 * Opening the bookmark hides the bar (it would sit over the bookmark); when
 * the bookmark closes, Sidebar.tsx announces "todohi:sidebar-bookmark-closed"
 * and the bar comes back.
 */
export type MobileNavTab = "memo" | "todo" | "planner";

type Props = {
    active: MobileNavTab | null;
    expanded: boolean;
    onExpandedChange: (expanded: boolean) => void;
    onMemo: () => void;
    onTodo: () => void;
    onPlanner: () => void;
    onStats: () => void;
};

export const SIDEBAR_BOOKMARK_CLOSED = "todohi:sidebar-bookmark-closed";

const MobileBottomNav: React.FC<Props> = ({ active, expanded, onExpandedChange, onMemo, onTodo, onPlanner, onStats }) => {
    const [isMoreOpen, setIsMoreOpen] = useState(false);
    const [showUserSettings, setShowUserSettings] = useState(false);
    const [confirmLogout, setConfirmLogout] = useState(false);
    const moreRef = useRef<HTMLDivElement | null>(null);

    // the bookmark closed: bring the bar back
    useEffect(() => {
        const handleClosed = () => onExpandedChange(true);
        window.addEventListener(SIDEBAR_BOOKMARK_CLOSED, handleClosed);
        return () => window.removeEventListener(SIDEBAR_BOOKMARK_CLOSED, handleClosed);
    }, [onExpandedChange]);

    // while the bar shows, the page leaves room for it (Layout.css)
    useEffect(() => {
        document.body.classList.toggle("has-mobile-bottom-nav", expanded);
        return () => document.body.classList.remove("has-mobile-bottom-nav");
    }, [expanded]);

    // a hidden bar keeps no menu open
    useEffect(() => {
        if (!expanded) setIsMoreOpen(false);
    }, [expanded]);

    // a tap anywhere else closes the More menu
    useEffect(() => {
        if (!isMoreOpen) return;
        const handlePointerDown = (event: PointerEvent) => {
            if (!moreRef.current?.contains(event.target as Node)) setIsMoreOpen(false);
        };
        document.addEventListener("pointerdown", handlePointerDown);
        return () => document.removeEventListener("pointerdown", handlePointerDown);
    }, [isMoreOpen]);

    const run = (action: () => void) => () => {
        setIsMoreOpen(false);
        action();
    };

    const openSidebar = run(() => {
        onExpandedChange(false);
        window.dispatchEvent(new CustomEvent("todohi:open-sidebar-bookmark"));
    });

    const tabClass = (tab: MobileNavTab) =>
        `mobile-book-bottom-nav-btn ${active === tab ? "mobile-book-bottom-nav-btn-home" : ""}`;

    return (
        <>
            <nav
                className={`mobile-book-bottom-nav ${expanded ? "is-expanded" : "is-minimized"}`}
                aria-label="Mobile navigation"
            >
                <div className="mobile-book-bottom-nav-inner">
                    <button type="button" className="mobile-book-bottom-nav-btn" aria-label="Open sidebar bookmark" onClick={openSidebar}>
                        <Icons.Sidebar className="mobile-book-bottom-nav-icon" />
                        <span className="mobile-book-bottom-nav-label">Sidebar</span>
                    </button>

                    <button
                        type="button"
                        className={tabClass("memo")}
                        aria-label="Open memo board"
                        aria-current={active === "memo" ? "page" : undefined}
                        onClick={run(onMemo)}
                    >
                        <Icons.Memo className="mobile-book-bottom-nav-icon" />
                        <span className="mobile-book-bottom-nav-label">Memo</span>
                    </button>

                    <button
                        type="button"
                        className={tabClass("todo")}
                        aria-label="Go to To-Do page"
                        aria-current={active === "todo" ? "page" : undefined}
                        onClick={run(onTodo)}
                    >
                        <Icons.Todo className="mobile-book-bottom-nav-icon" />
                        <span className="mobile-book-bottom-nav-label">Todo</span>
                    </button>

                    <button
                        type="button"
                        className={tabClass("planner")}
                        aria-label="Open planner page"
                        aria-current={active === "planner" ? "page" : undefined}
                        onClick={run(onPlanner)}
                    >
                        <Icons.Planner className="mobile-book-bottom-nav-icon" />
                        <span className="mobile-book-bottom-nav-label">Planner</span>
                    </button>

                    <div
                        ref={moreRef}
                        className={`mobile-book-bottom-nav-item mobile-book-bottom-nav-menu-item ${isMoreOpen ? "is-open" : ""}`}
                    >
                        <button
                            type="button"
                            className={`mobile-book-bottom-nav-btn ${isMoreOpen ? "is-active" : ""}`}
                            aria-haspopup="menu"
                            aria-expanded={isMoreOpen}
                            aria-label="Open more menu"
                            onClick={() => setIsMoreOpen((open) => !open)}
                        >
                            <Icons.Menu className="mobile-book-bottom-nav-icon" />
                            <span className="mobile-book-bottom-nav-label">More</span>
                        </button>

                        <div className="mobile-book-bottom-nav-menu mobile-book-bottom-nav-menu-settings" role="menu" aria-label="More actions">
                            <button
                                type="button"
                                className="mobile-book-bottom-nav-menu-btn"
                                role="menuitem"
                                onClick={run(onStats)}
                            >
                                <Icons.Stats className="mobile-book-bottom-nav-menu-icon" />
                                <span>Stats</span>
                            </button>
                            <button
                                type="button"
                                className="mobile-book-bottom-nav-menu-btn"
                                role="menuitem"
                                onClick={run(() => setShowUserSettings(true))}
                            >
                                <Icons.User className="mobile-book-bottom-nav-menu-icon" />
                                <span>User Settings</span>
                            </button>
                            <button
                                type="button"
                                className="mobile-book-bottom-nav-menu-btn mobile-book-bottom-nav-menu-btn-danger"
                                role="menuitem"
                                onClick={run(() => setConfirmLogout(true))}
                            >
                                <Icons.Off className="mobile-book-bottom-nav-menu-icon" />
                                <span>Logout</span>
                            </button>
                        </div>
                    </div>
                </div>
            </nav>

            {showUserSettings ? <UserSettingsModal onClose={() => setShowUserSettings(false)} /> : null}
            <LogoutConfirmModal open={confirmLogout} onClose={() => setConfirmLogout(false)} />
        </>
    );
};

export default MobileBottomNav;
