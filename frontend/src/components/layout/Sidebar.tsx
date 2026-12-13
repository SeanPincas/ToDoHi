import { useState, useEffect, useRef, useCallback } from "react";
import "./Sidebar.css";
import { useNavigate, useLocation } from "react-router-dom";
import { Icons } from "../../styles/iconLibrary";

import {
    getFailedTasksYesterdayPreview,
    REPEAT_REVIEW_REFRESH_EVENT,
    type FailedYesterdayItem
} from "../../utils/repeatReview";

import { useAuthContext } from "../../context/AuthContext";
import LogoutConfirmModal from "../common/modals/LogoutConfirmModal";
import { useQuote } from "../../context/QuoteContext";
import { getMe } from "../../api/userApi";

import ThemeToggle from "../common/themeToggle/ThemeToggle";
import { getBookmarkTheme, loadBookmarkThemeImage } from "../../utils/bookmarkStyles";
import anahawImage from "../../assets/anahaw.webp";

import UserSettingsModal from "../common/modals/UserSettingsModal";
import { useTodo } from "../../context/TodoContext";
import { profilePictureSrc } from "../../utils/uploadUrl";


const Sidebar = () => {
    const [open, setOpen] = useState(false);
    const [username, setUsername] = useState("Username");
    const [showUserSettingsModal, setShowUserSettingsModal] = useState(false);
    const [sidebarMetrics, setSidebarMetrics] = useState<React.CSSProperties>({});
    const [dragOffset, setDragOffset] = useState(0);
    const [isDragging, setIsDragging] = useState(false);

    const navigate = useNavigate();
    const location = useLocation();
    // which page the rail marks as current (gold-tooled leather patch)
    const onDashboard = location.pathname === "/";
    const onMemoBoard = location.pathname.startsWith("/memoboard");
    const { theme, toggleTheme, user } = useAuthContext();
    // every Log out asks first (LogoutConfirmModal)
    const [confirmLogout, setConfirmLogout] = useState(false);
    const { currentQuote } = useQuote();
    const { openModal } = useTodo();
    const bookmarkTheme = getBookmarkTheme(user?.preference?.bookmarkStyle);
    const [bookmarkImage, setBookmarkImage] = useState("");

    const [failedTasksYesterday, setFailedTasksYesterday] = useState<FailedYesterdayItem[]>([]);
    // the "N missed yesterday" pill opens a short list of their names
    const [showMissed, setShowMissed] = useState(false);

    const sidebarRef = useRef<HTMLElement | null>(null);
    const dragStateRef = useRef<{
        startX: number;
        startOffset: number;
        minOffset: number;
        maxOffset: number;
    } | null>(null);
    const dragBoundsRef = useRef({
        minOffset: -64,
        maxOffset: 0,
    });

    // tell the phone tab bar when the bookmark closes, so it can come back
    const wasOpenRef = useRef(false);
    useEffect(() => {
        if (wasOpenRef.current && !open) {
            window.dispatchEvent(new CustomEvent("todohi:sidebar-bookmark-closed"));
        }
        wasOpenRef.current = open;
    }, [open]);

    const toggleSidebar = () => setOpen((prev) => !prev);
    const closeSidebar = () => setOpen(false);

    useEffect(() => {
        const loadSidebarMeta = async () => {
            try {
                const user = await getMe();

                if (user?.username) {
                    setUsername(user.isGuest ? "Guest" : user.username);
                }

                const failedPreview = await getFailedTasksYesterdayPreview();
                setFailedTasksYesterday(failedPreview);
            } catch (err) {
                console.error("[Sidebar] Failed loading:", err);
            }
        };

        loadSidebarMeta();

        const handleRepeatReviewRefresh = () => {
            loadSidebarMeta();
        };

        window.addEventListener(REPEAT_REVIEW_REFRESH_EVENT, handleRepeatReviewRefresh);

        return () => {
            window.removeEventListener(REPEAT_REVIEW_REFRESH_EVENT, handleRepeatReviewRefresh);
        };
    }, []);

    useEffect(() => {
        let isActive = true;

        loadBookmarkThemeImage(user?.preference?.bookmarkStyle)
            .then((image) => {
                if (isActive) {
                    setBookmarkImage(image);
                }
            })
            .catch((error) => {
                console.error("[Sidebar] Failed loading bookmark theme image:", error);
            });

        return () => {
            isActive = false;
        };
    }, [user?.preference?.bookmarkStyle]);

    useEffect(() => {
        setOpen(false);
    }, [location.pathname]);

    useEffect(() => {
        if (!open) return;

        const handlePointerDownOutside = (event: MouseEvent | PointerEvent) => {
            const sidebarElement = sidebarRef.current;
            const target = event.target as Node | null;

            if (!sidebarElement || !target) return;
            if (sidebarElement.contains(target)) return;

            setOpen(false);
        };

        document.addEventListener("pointerdown", handlePointerDownOutside);

        return () => {
            document.removeEventListener("pointerdown", handlePointerDownOutside);
        };
    }, [open]);

    useEffect(() => {
        const handleOpenSidebarBookmark = () => {
            setOpen(true);
        };

        window.addEventListener("todohi:open-sidebar-bookmark", handleOpenSidebarBookmark);

        return () => {
            window.removeEventListener("todohi:open-sidebar-bookmark", handleOpenSidebarBookmark);
        };
    }, []);

    const measureSidebarBounds = useCallback(() => {
        const shell = sidebarRef.current?.closest(".book-shell") as HTMLElement | null;
        const dashboardContainer = document.querySelector(".dashboard-container") as HTMLElement | null;
        const notebookSheet = document.querySelector(".notebook-sheet") as HTMLElement | null;
        const targetSource = dashboardContainer ?? notebookSheet;
        const railAnchorSource = notebookSheet ?? targetSource;

        if (!shell || !targetSource || !railAnchorSource) return;

        const shellRect = shell.getBoundingClientRect();
        const targetRect = targetSource.getBoundingClientRect();
        const railAnchorRect = railAnchorSource.getBoundingClientRect();
        const computedSidebar = sidebarRef.current ? window.getComputedStyle(sidebarRef.current) : null;
        const railWidth = computedSidebar ? Number.parseFloat(computedSidebar.getPropertyValue("--rail-width")) || 58 : 58;
        const railEdgeOverlap = computedSidebar ? Number.parseFloat(computedSidebar.getPropertyValue("--rail-edge-overlap")) || 1 : 1;
        const panelWidth = computedSidebar ? Number.parseFloat(computedSidebar.getPropertyValue("--panel-width")) || 264 : 264;
        const topPx = Math.max(0, targetRect.top - shellRect.top);
        const heightPx = Math.max(0, targetRect.height);
        const baseLeft = railAnchorRect.left - shellRect.left - railWidth - railEdgeOverlap;
        const minLeft = targetRect.left - shellRect.left - railWidth - Math.min(Math.max(railWidth * 0.9, 44), railWidth + 18);
        const maxLeft = Math.max(
            baseLeft,
            targetRect.right - shellRect.left - railWidth - panelWidth - 6
        );
        const minOffset = minLeft - baseLeft;
        const maxOffset = maxLeft - baseLeft;

        dragBoundsRef.current = {
            minOffset,
            maxOffset,
        };

        setSidebarMetrics({
            ["--sidebar-top" as string]: `${topPx}px`,
            ["--sidebar-height" as string]: `${heightPx}px`,
            ["--sidebar-base-left" as string]: `${baseLeft}px`,
            ["--sidebar-min-offset" as string]: `${minOffset}px`,
            ["--sidebar-max-offset" as string]: `${maxOffset}px`,
        });

        setDragOffset((currentOffset) => Math.min(maxOffset, Math.max(minOffset, currentOffset)));
    }, []);

    useEffect(() => {
        measureSidebarBounds();

        const shell = sidebarRef.current?.closest(".book-shell") as HTMLElement | null;
        const dashboardContainer = document.querySelector(".dashboard-container") as HTMLElement | null;
        const notebookSheet = document.querySelector(".notebook-sheet") as HTMLElement | null;
        const observedNodes = [shell, dashboardContainer, notebookSheet].filter(Boolean) as HTMLElement[];

        if (observedNodes.length === 0) return;

        const resizeObserver = new ResizeObserver(() => {
            measureSidebarBounds();
        });

        observedNodes.forEach((node) => resizeObserver.observe(node));
        window.addEventListener("resize", measureSidebarBounds);

        return () => {
            resizeObserver.disconnect();
            window.removeEventListener("resize", measureSidebarBounds);
        };
    }, [measureSidebarBounds, location.pathname]);

    useEffect(() => {
        if (!isDragging) return;

        const handlePointerMove = (event: PointerEvent) => {
            const dragState = dragStateRef.current;
            if (!dragState) return;

            const nextOffset = dragState.startOffset + (event.clientX - dragState.startX);
            setDragOffset(Math.min(dragState.maxOffset, Math.max(dragState.minOffset, nextOffset)));
        };

        const handlePointerUp = () => {
            dragStateRef.current = null;
            setIsDragging(false);
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);

        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
        };
    }, [isDragging]);

    const handleDragStart = (event: React.PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return;

        dragStateRef.current = {
            startX: event.clientX,
            startOffset: dragOffset,
            minOffset: dragBoundsRef.current.minOffset,
            maxOffset: dragBoundsRef.current.maxOffset,
        };

        setIsDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
        event.preventDefault();
    };

    return (
        <>
            <aside
                ref={sidebarRef}
                className={`sidebar ${open ? "open" : "collapsed"} ${isDragging ? "dragging" : ""}`}
                style={{
                    ...sidebarMetrics,
                    ["--sidebar-drag-offset" as string]: `${dragOffset}px`,
                    ["--sidebar-bookmark-burger-icon" as string]: bookmarkTheme.burgerIcon,
                    ["--sidebar-bookmark-burger-hover" as string]: bookmarkTheme.burgerHover,
                    ["--sidebar-bookmark-drag-idle" as string]: bookmarkTheme.dragHandleIdle,
                    ["--sidebar-bookmark-drag-hover" as string]: bookmarkTheme.dragHandleHover,
                }}
            >
                <button
                    type="button"
                    className="sidebar-drag-handle"
                    aria-label="Drag sidebar bookmark horizontally"
                    onPointerDown={handleDragStart}
                />
                <div className="sidebar-tab sidebar-tab-top" aria-label="Sidebar quick actions">
                    <button
                        className={`sidebar-rail-btn sidebar-rail-toggle`}
                        onClick={toggleSidebar}
                        aria-expanded={open}
                        aria-label={open ? "Collapse sidebar settings" : "Open sidebar settings"}
                        data-tooltip="Menu"
                        data-tooltip-side="right"
                    >
                        <span className="sidebar-rail-btn-icons">
                            <Icons.Menu />
                        </span>
                    </button>
                    <button
                        className={`sidebar-rail-btn ${onDashboard ? "is-active" : ""}`}
                        onClick={() => navigate("/")}
                        aria-label="Go to Dashboard"
                        data-tooltip="Dashboard"
                        data-tooltip-side="right"
                        aria-current={onDashboard ? "page" : undefined}
                    >
                        <Icons.Home />
                    </button>
                    <button
                        className={`sidebar-rail-btn ${onMemoBoard ? "is-active" : ""}`}
                        onClick={() => navigate("/memoboard")}
                        aria-label="Go to Memo Board"
                        data-tooltip="Memo Board"
                        data-tooltip-side="right"
                        aria-current={onMemoBoard ? "page" : undefined}
                    >
                        <Icons.Memo />
                    </button>
                    <button
                        className={`sidebar-rail-btn`}
                        onClick={() => openModal("taskArchive")}
                        aria-label="Open Task Archive"
                        data-tooltip="Task Archive"
                        data-tooltip-side="right"
                    >
                        <Icons.Archive />
                    </button>
                </div>

                <div className="sidebar-tab sidebar-tab-bottom-group" aria-label="Sidebar account quick actions">
                    <button
                        className={`sidebar-rail-btn`}
                        onClick={() => setShowUserSettingsModal(true)}
                        aria-label="Open user settings"
                        data-tooltip="User settings"
                        data-tooltip-side="right"
                    >
                        <Icons.User />
                    </button>
                    <button
                        className={`sidebar-rail-btn sidebar-rail-btn-logout`}
                        onClick={() => setConfirmLogout(true)}
                        aria-label="Logout"
                        data-tooltip="Log out"
                        data-tooltip-side="right"
                    >
                        <Icons.Off />
                    </button>
                </div>

                <div
                    className="sidebar-panel bm-ribbon"
                    style={{
                        ["--sidebar-bookmark-image" as string]: bookmarkImage ? `url("${bookmarkImage}")` : "none",
                        ["--sidebar-bookmark-overlay-top" as string]: bookmarkTheme.overlayTop,
                        ["--sidebar-bookmark-overlay-bottom" as string]: bookmarkTheme.overlayBottom,
                        ["--sidebar-bookmark-ink" as string]: bookmarkTheme.ink,
                        ["--sidebar-bookmark-muted-ink" as string]: bookmarkTheme.mutedInk,
                        ["--sidebar-bookmark-border" as string]: bookmarkTheme.border,
                        ["--sidebar-bookmark-surface" as string]: bookmarkTheme.surface,
                        ["--sidebar-bookmark-surface-hover" as string]: bookmarkTheme.surfaceHover,
                        ["--sidebar-bookmark-soft-surface" as string]: bookmarkTheme.softSurface,
                        ["--sidebar-bookmark-surface-ink" as string]: bookmarkTheme.surfaceInk,
                        ["--sidebar-bookmark-surface-muted-ink" as string]: bookmarkTheme.surfaceMutedInk,
                        ["--sidebar-bookmark-surface-border" as string]: bookmarkTheme.surfaceBorder,
                        ["--sidebar-bookmark-divider" as string]: bookmarkTheme.divider,
                        ["--sidebar-bookmark-heading-border" as string]: bookmarkTheme.headingBorder,
                        ["--sidebar-bookmark-guide" as string]: bookmarkTheme.guide,
                        ["--sidebar-bookmark-guide-hover" as string]: bookmarkTheme.guideHover,
                        ["--sidebar-bookmark-logo-halo-inner" as string]: bookmarkTheme.logoHaloInner,
                        ["--sidebar-bookmark-logo-halo-outer" as string]: bookmarkTheme.logoHaloOuter,
                        ["--sidebar-bookmark-button-surface" as string]: bookmarkTheme.buttonSurface,
                        ["--sidebar-bookmark-button-surface-hover" as string]: bookmarkTheme.buttonSurfaceHover,
                        ["--sidebar-bookmark-profile-surface" as string]: bookmarkTheme.profileWrapperSurface,
                        ["--sidebar-bookmark-footer-ink" as string]: bookmarkTheme.footerInk,
                        ["--sidebar-bookmark-toggle-border" as string]: bookmarkTheme.toggleBorder,
                        ["--blue-dark" as string]: bookmarkTheme.surfaceBorder,
                        ["--text-main" as string]: bookmarkTheme.surfaceInk,
                        ["--white" as string]: bookmarkTheme.surface,
                        ["--blue-light" as string]: bookmarkTheme.softSurface,
                        ["--btn-primary-hover" as string]: bookmarkTheme.surfaceHover,
                        ["--paper-bg" as string]: bookmarkTheme.surface,
                        ["--guide-accent" as string]: bookmarkTheme.guide,
                        ["--guide-accent-hover" as string]: bookmarkTheme.guideHover,
                    }}
                >
                    <button
                        className="sidebar-panel-burger"
                        onClick={closeSidebar}
                        aria-label="Collapse sidebar"
                        data-tooltip="Collapse sidebar"
                    >
                        <Icons.Menu />
                    </button>

                    {/* ---- the bookmark: a ribbon of the chosen pattern, frosted paper panels on it ---- */}
                    <div className="bm-stitch bm-stitch--left" aria-hidden="true" />
                    <div className="bm-stitch bm-stitch--right" aria-hidden="true" />

                    <div className="bm-panel bm-logo">
                        <img src="/logo.webp" alt="ToDoHi" className="bm-logo-img" />
                        <p className="bm-quote">“{currentQuote}”</p>
                    </div>

                    <nav className="bm-panel bm-nav" aria-label="Pages">
                        <button
                            type="button"
                            className={`bm-nav-row ${onDashboard ? "is-current" : ""}`}
                            aria-current={onDashboard ? "page" : undefined}
                            onClick={() => {
                                closeSidebar();
                                navigate("/");
                            }}
                        >
                            <Icons.Home aria-hidden="true" />
                            <span>Dashboard</span>
                        </button>
                        <button
                            type="button"
                            className={`bm-nav-row ${onMemoBoard ? "is-current" : ""}`}
                            aria-current={onMemoBoard ? "page" : undefined}
                            onClick={() => {
                                closeSidebar();
                                navigate("/memoboard");
                            }}
                        >
                            <Icons.Memo aria-hidden="true" />
                            <span>Memo Board</span>
                        </button>
                        <button
                            type="button"
                            className="bm-nav-row"
                            onClick={() => {
                                closeSidebar();
                                openModal("taskArchive");
                            }}
                        >
                            <Icons.Archive aria-hidden="true" />
                            <span>Task Archive</span>
                        </button>
                    </nav>

                    {/* last active day's missed tasks: a red pill, their names on a tap */}
                    {failedTasksYesterday.length > 0 ? (
                        <div className="bm-missed">
                            <button
                                type="button"
                                className="bm-missed-pill"
                                aria-expanded={showMissed}
                                onClick={() => setShowMissed((v) => !v)}
                            >
                                <b>{failedTasksYesterday.length}</b>
                                <span>missed last active day</span>
                                <Icons.DropdownArrow className={`bm-missed-caret ${showMissed ? "is-open" : ""}`} aria-hidden="true" />
                            </button>
                            {showMissed && (
                                <ul className="bm-panel bm-missed-list">
                                    {failedTasksYesterday.map((task) => (
                                        <li key={task._id}>{task.title}</li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ) : (
                        <p className="bm-missed-none">
                            <Icons.Confirm aria-hidden="true" />
                            <span>Nothing missed last active day</span>
                        </p>
                    )}

                    <div className="bm-spacer" />

                    <div className="bm-panel bm-profile">
                        <button
                            type="button"
                            className="bm-profile-row"
                            onClick={() => setShowUserSettingsModal(true)}
                            aria-label="Open user settings"
                            data-tooltip="User settings"
                        >
                            <img src={profilePictureSrc(user?.profilePicture)} alt="" className="bm-profile-pic" />
                            <span className="bm-profile-name">{username}</span>
                            <img src={anahawImage} alt="" className="bm-profile-anahaw" aria-hidden="true" />
                        </button>
                        <button type="button" className="btn btn--danger bm-logout" onClick={() => setConfirmLogout(true)}>
                            <Icons.Off aria-hidden="true" />
                            <span>Log out</span>
                        </button>
                    </div>

                    <div className="bm-foot">
                        <span className="bm-foot-chip">© 2026 ToDoHi</span>
                        <div className="sidebar-theme-toggle">
                            <ThemeToggle theme={theme} onToggle={toggleTheme} />
                        </div>
                    </div>
                </div>

            </aside>

            {showUserSettingsModal && <UserSettingsModal onClose={() => setShowUserSettingsModal(false)} />}
            <LogoutConfirmModal open={confirmLogout} onClose={() => setConfirmLogout(false)} />
        </>
    );
};

export default Sidebar;



