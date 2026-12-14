// ============================================================================
// MemoBoardPage.tsx
// ============================================================================

import React, { useRef, useLayoutEffect, useState, useEffect } from "react";
import { useNavigate, useLocation } from "react-router-dom";

import { updateMemoLayout } from "../api/memoApi";
import { updateUserPreferences } from "../api/userApi";
import { useMemoContext } from "../context/MemoContext";
import { useAuthContext } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import MobileBottomNav from "../components/layout/MobileBottomNav";
import { Icons } from "../styles/iconLibrary";
import {
    DEFAULT_FRAME_STYLE,
    getFrameTheme,
    loadFrameStyleAsset,
    normalizeFrameStyle,
} from "../utils/frameStyles";
import { getWallpaperTheme } from "../utils/wallpaperStyles";
import NamePlate from "../components/memo/NamePlate";
import BoardEdgeString from "../components/memo/BoardEdgeString";
import PinOptionModal from "../components/memo/PinOptionModal";
import type { MemoKind } from "../api/memoApi";
import BoardStyleCard, { type BoardStyleField } from "../components/memo/BoardStyleCard";

import "./MemoBoardPage.css";

import { DndContext, type DragStartEvent, type DragEndEvent } from "@dnd-kit/core";
import DraggableMemoItem from "../components/memo/DraggableMemoItem";
import { computeNewPinPct } from "../utils/memoUtils/memoPosition";
import { getMemoBoardMetrics } from "../utils/memoUtils/memoBoardMetrics";
import { isPictureKind } from "../utils/memoUtils/memoUtils";

// ----------------------------------------------------------------------------
// PAGE COMPONENT
// ----------------------------------------------------------------------------

const MemoBoardPage: React.FC = () => {
    const { user, refreshUser, theme } = useAuthContext();
    const toast = useToast();
    const isDark = theme === "dark";
    const {
        memos,
        loading,
        boardMode,
        setBoardMode,
        openModal,
        moveMemo,
        setActiveMemoId,

        edgeHit,

        bringMemoForward,
        sendMemoBackward,
        bringMemoToTop,
        transformMemo,

        activeMemoId,

        buildLayoutPayload,
    } = useMemoContext();

    const navigate = useNavigate();
    const location = useLocation();

    // phones: the same bottom tab bar as the dashboard, with Memo marked
    const PHONE_QUERY = "(max-width: 1023px)"; // phones + tablets
    const [isPhone, setIsPhone] = useState(() => typeof window !== "undefined" && window.matchMedia(PHONE_QUERY).matches);
    const [isBottomNavExpanded, setIsBottomNavExpanded] = useState(true);
    const memoPageRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const query = window.matchMedia(PHONE_QUERY);
        const onChange = () => setIsPhone(query.matches);
        query.addEventListener("change", onChange);
        return () => query.removeEventListener("change", onChange);
    }, []);

    // like the dashboard: the rail hides and the bookmark opens from the bar
    useEffect(() => {
        const wrapper = memoPageRef.current?.closest(".layout-wrapper");
        if (!(wrapper instanceof HTMLElement)) return;
        wrapper.classList.toggle("mobile-dashboard-nav-mode", isPhone);
        return () => wrapper.classList.remove("mobile-dashboard-nav-mode");
    }, [isPhone]);

    // Memo id passed from MemoPreview via navigate("/memoboard", { state })
    // sent by the dashboard: open this memo, or the Add Memo page, on arrival
    const navState = location.state as { openMemoId?: string; openAddMemo?: boolean } | null;
    const openMemoId = navState?.openMemoId ?? null;
    const openAddMemo = Boolean(navState?.openAddMemo);

    // -------------------------------------------------------------------------
    // CORK BOARD REF + SIZE STATE (SOURCE OF TRUTH)
    // -------------------------------------------------------------------------
    const boardRef = useRef<HTMLDivElement | null>(null);

    const [boardSize, setBoardSize] = useState({
        width: 0,
        height: 0,
        boundaryPadding: 11,
    });
    const [isMultiDeleteMode, setIsMultiDeleteMode] = useState(false);
    const [selectedMemoIds, setSelectedMemoIds] = useState<Set<string>>(new Set());
    const [busyDelete] = useState(false);
    const [memoFrameImage, setMemoFrameImage] = useState("");
    // Board style card + its picks (shown at once; saved in the background)
    const [showBoardStyle, setShowBoardStyle] = useState(false);
    const [boardStyle, setBoardStyle] = useState<Record<BoardStyleField, string | undefined>>({
        namePlateStyle: undefined,
        frameStyle: undefined,
        wallpaperStyle: undefined,
    });

    // -------------------------------------------------------------------------
    // MEASURE BOARD SIZE ON MOUNT
    // -------------------------------------------------------------------------
    useLayoutEffect(() => {
        if (!boardRef.current) return;

        const measureBoard = () => {
            if (!boardRef.current) return;

            const rect = boardRef.current.getBoundingClientRect();
            const metrics = getMemoBoardMetrics(boardRef.current);

            setBoardSize({
                width: rect.width,
                height: rect.height,
                boundaryPadding: metrics.boundaryPadding,
            });
        };

        measureBoard();
        const resizeObserver = new ResizeObserver(measureBoard);
        resizeObserver.observe(boardRef.current);
        window.addEventListener("resize", measureBoard);

        return () => {
            resizeObserver.disconnect();
            window.removeEventListener("resize", measureBoard);
        };
    }, []);

    // AUTO OPEN MEMO WHEN NAVIGATED FROM DASHBOARD PREVIEW
    useEffect(() => {
        if (!openMemoId) return;

        setActiveMemoId(openMemoId);
        openModal("view", openMemoId);
        navigate("/memoboard", { replace: true });
    }, [openMemoId, navigate, openModal, setActiveMemoId]);

    useEffect(() => {
        if (!openAddMemo) return;

        openModal("add");
        navigate("/memoboard", { replace: true });
    }, [navigate, openAddMemo, openModal]);

    useEffect(() => {
        setBoardStyle({
            namePlateStyle: user?.preference?.namePlateStyle,
            frameStyle: normalizeFrameStyle(user?.preference?.frameStyle),
            wallpaperStyle: user?.preference?.wallpaperStyle ?? "wallpaper-1",
        });
    }, [user?.preference?.namePlateStyle, user?.preference?.frameStyle, user?.preference?.wallpaperStyle]);

    const memoWallpaperTheme = getWallpaperTheme(boardStyle.wallpaperStyle);
    const memoFrameTheme = getFrameTheme(boardStyle.frameStyle);
    // the Board style button: beside Dashboard on wide screens, in the
    // second row with the actions on tablets and phones (CSS shows one)
    const boardStyleButton = (placement: string) => (
        <button
            type="button"
            className={`btn btn--secondary memo-hdr-btn ${placement}`}
            onClick={() => setShowBoardStyle(true)}
            aria-haspopup="dialog"
        >
            <Icons.Palette aria-hidden="true" />
            <span className="memo-hdr-label">Board style</span>
        </button>
    );
    const boardOwnerName = user?.isGuest ? "Guest" : user?.username || "My";

    useEffect(() => {
        let isActive = true;

        loadFrameStyleAsset(boardStyle.frameStyle ?? DEFAULT_FRAME_STYLE)
            .then((image) => {
                if (isActive) {
                    setMemoFrameImage(image);
                }
            })
            .catch((error) => {
                console.error("[MemoBoardPage] Failed loading frame image:", error);
            });

        return () => {
            isActive = false;
        };
    }, [boardStyle.frameStyle]);

    // -------------------------------------------------------------------------
    // HANDLERS
    // -------------------------------------------------------------------------

    // Add opens the Pin Option Modal (pick a memo, list, image, polaroid or sticker)
    const [showPinOption, setShowPinOption] = useState(false);
    const handleAddMemo = () => {
        setShowPinOption(true);
    };
    const handlePickKind = (kind: MemoKind) => {
        setShowPinOption(false);
        openModal("add", { kind });
    };

    // Board style: the card sends its picks only on Save; the board changes
    // once the server has them
    const handleBoardStyleSave = async (changes: Partial<Record<BoardStyleField, string>>) => {
        try {
            await updateUserPreferences(changes);
            setBoardStyle((prev) => ({ ...prev, ...changes }));
            await refreshUser();
            toast.success("Board style saved");
        } catch (error) {
            console.error("[MemoBoardPage] Failed saving the board style:", error);
            toast.error("Couldn't save the board style", "Nothing was changed. Try again.");
            throw error; // the card stays open with the picks
        }
    };

    const toggleMemoDeleteSelection = (memoId: string) => {
        if (!isMultiDeleteMode) return;

        setSelectedMemoIds((prev) => {
            const next = new Set(prev);
            if (next.has(memoId)) {
                next.delete(memoId);
            } else {
                next.add(memoId);
            }
            return next;
        });
    };

    const handleEnterMultiDeleteMode = () => {
        setBoardMode("view");
        setActiveMemoId(null);
        setIsMultiDeleteMode(true);
        setSelectedMemoIds(new Set());
    };

    const handleCancelMultiDeleteMode = () => {
        setIsMultiDeleteMode(false);
        setSelectedMemoIds(new Set());
    };

    const handleDeleteSelectedMemos = () => {
        if (selectedMemoIds.size === 0 || busyDelete) return;

        openModal("deleteConfirm", {
            memoIds: Array.from(selectedMemoIds),
            onConfirmSuccess: () => {
                setSelectedMemoIds(new Set());
                setIsMultiDeleteMode(false);
            },
        });
    };


    const handleDragStart = (event: DragStartEvent) => {
        if (boardMode !== "edit") return;

        // DnD-kit allows string | number → we enforce string IDs in our app
        const memoId = event.active.id as string;
        // Selection source of truth
        setActiveMemoId(memoId);
        // Auto bring to top (frontend-only)
        bringMemoToTop(memoId);
    };

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, delta } = event;

        if (!active || !delta) return;

        const memoId = active.id as string;
        const memo = memos.find(m => m._id === memoId);
        if (!memo) return;

        // Board must be measured before math
        if (boardSize.width === 0 || boardSize.height === 0) return;

        // Convert delta pixels → new percentage pin position
        const { xPct, yPct } = computeNewPinPct({
            xPct: memo.position.xPct,
            yPct: memo.position.yPct,
            deltaX: delta.x,
            deltaY: delta.y,
            boardWidth: boardSize.width,
            boardHeight: boardSize.height,
            boundaryPadding: boardSize.boundaryPadding,
        });

        // Frontend-only state update
        moveMemo(memoId, xPct, yPct);
    };

    // DONE → COMMIT LAYOUT
    const handleDone = async () => {
        try {
            // Build final layout snapshot
            const payload = buildLayoutPayload();


            // 2Persist once (no spam, no debounce)
            await updateMemoLayout(payload);

            // Exit edit mode
            setBoardMode("view");
            setActiveMemoId(null);
        } catch (err) {
            console.error("[MemoBoardPage] Failed saving the memo layout:", err);
            // still in edit mode, so nothing is lost: offer the same save again
            toast.error("Couldn't save the layout", "Your board is still in edit mode.", { label: "Try again", onClick: handleDone });
        }
    };

    // the picked memo's turn / size / mirror, for the edit bar
    const activeMemo = activeMemoId ? memos.find((memo) => memo._id === activeMemoId) ?? null : null;
    const activeIsTransformed = Boolean(
        activeMemo &&
            ((activeMemo.transform?.rotation ?? 0) !== 0 ||
                (activeMemo.transform?.scale ?? 1) !== 1 ||
                activeMemo.transform?.flipX)
    );

    const activeMemoOrderIndex = activeMemoId
        ? memos.findIndex((memo) => memo._id === activeMemoId)
        : -1;

    const activeMemoOrderParts = activeMemoOrderIndex >= 0
        ? {
            current: `${activeMemoOrderIndex + 1}`,
            total: `${memos.length}`,
        }
        : {
            current: "--",
            total: "--",
        };

    const selectedDeleteCount = selectedMemoIds.size;

    const handleFrameMouseDownCapture = (event: React.MouseEvent<HTMLDivElement>) => {
        if (boardMode !== "edit") return;

        const target = event.target as HTMLElement | null;
        if (!target) return;

        // clicks that keep the picked memo picked: the memo itself, its
        // rotate / resize knobs, and the edit bar (stack order, Reset, Flip)
        if (
            target.closest(".memo-card-overlay") ||
            target.closest(".memo-handle") ||
            target.closest(".memo-board-topbar-controls")
        ) {
            return;
        }

        setActiveMemoId(null);
    };

    // -------------------------------------------------------------------------
    // RENDER
    // -------------------------------------------------------------------------

    return (
        <div
            ref={memoPageRef}
            className="memo-board-page"
            style={{
                ["--memo-page-bg-base" as string]: memoWallpaperTheme.pageBase,
                ["--memo-page-title-ink" as string]: memoWallpaperTheme.titleInk,
                ["--memo-page-bg-layer-1" as string]: memoWallpaperTheme.pageLayers[0] ?? "none",
                ["--memo-page-bg-layer-2" as string]: memoWallpaperTheme.pageLayers[1] ?? "none",
                ["--memo-page-bg-layer-3" as string]: memoWallpaperTheme.pageLayers[2] ?? "none",
                ["--memo-page-title-border" as string]: memoFrameTheme.titleBorder,
                ["--memo-page-bg-size-1" as string]: memoWallpaperTheme.pageSizes?.[0] ?? "cover",
                ["--memo-page-bg-size-2" as string]: memoWallpaperTheme.pageSizes?.[1] ?? "cover",
                ["--memo-page-bg-size-3" as string]: memoWallpaperTheme.pageSizes?.[2] ?? "cover",
                ["--memo-page-bg-position-1" as string]: memoWallpaperTheme.pagePositions?.[0] ?? "center",
                ["--memo-page-bg-position-2" as string]: memoWallpaperTheme.pagePositions?.[1] ?? "center",
                ["--memo-page-bg-position-3" as string]: memoWallpaperTheme.pagePositions?.[2] ?? "center",
                ["--memo-page-bg-repeat-1" as string]: memoWallpaperTheme.pageRepeats?.[0] ?? "no-repeat",
                ["--memo-page-bg-repeat-2" as string]: memoWallpaperTheme.pageRepeats?.[1] ?? "no-repeat",
                ["--memo-page-bg-repeat-3" as string]: memoWallpaperTheme.pageRepeats?.[2] ?? "no-repeat",
                ["--memo-frame-image" as string]: memoFrameImage ? `url("${memoFrameImage}")` : undefined,
            }}
        >
            <div
                className="memo-board-frame"
                onMouseDownCapture={handleFrameMouseDownCapture}
            >

                {/* ======================= HEADER ======================= */}
                <div className={`memo-board-topbar ${boardMode === "edit" ? "stack-mode" : ""}`}>

                    {/* LEFT: back to the dashboard, board style */}
                    <div className="memo-board-topbar-left">
                        <button type="button" className="btn btn--primary memo-hdr-btn" onClick={() => navigate("/")} aria-label="Dashboard">
                            <Icons.Home aria-hidden="true" />
                            <span className="memo-hdr-label">Dashboard</span>
                        </button>
                        {boardStyleButton("memo-hdr-style--wide")}
                    </div>

                    {/* CENTER: the name plate */}
                    <div className="memo-board-title-group">
                        <NamePlate
                            text={`${boardOwnerName}'s Memo Board`}
                            style={isDark ? "plate-chalk" : boardStyle.namePlateStyle}
                            className="memo-board-name-plate"
                        />
                    </div>

                    {/* RIGHT: the board's actions for the current mode */}
                    <div className="memo-board-topbar-controls">
                        {/* tablets and phones: Board style moves down here, by the actions */}
                        {boardStyleButton("memo-hdr-style--narrow")}

                        {boardMode === "view" && !isMultiDeleteMode && (
                            <>
                                <button type="button" className="btn btn--primary memo-hdr-btn" onClick={() => setBoardMode("edit")} disabled={memos.length === 0}>
                                    <Icons.Edit aria-hidden="true" />
                                    <span className="memo-hdr-label">Edit</span>
                                </button>
                                <button type="button" className="btn btn--danger memo-hdr-btn" onClick={handleEnterMultiDeleteMode} disabled={memos.length === 0}>
                                    <Icons.Delete aria-hidden="true" />
                                    <span className="memo-hdr-label">Delete</span>
                                </button>
                                <button type="button" className="btn btn--success memo-hdr-btn" onClick={handleAddMemo}>
                                    <Icons.Add aria-hidden="true" />
                                    <span className="memo-hdr-label">Add</span>
                                </button>
                            </>
                        )}

                        {boardMode === "view" && isMultiDeleteMode && (
                            <>
                                <button type="button" className="btn btn--secondary memo-hdr-btn" onClick={handleCancelMultiDeleteMode} disabled={busyDelete}>
                                    <Icons.Close aria-hidden="true" />
                                    <span className="memo-hdr-label">Cancel</span>
                                </button>
                                {/* the hint floats under Delete, in the tooltip look */}
                                <div className="memo-stack-wrap">
                                    <button
                                        type="button"
                                        className="btn btn--danger memo-hdr-btn"
                                        onClick={handleDeleteSelectedMemos}
                                        disabled={selectedDeleteCount === 0 || busyDelete}
                                    >
                                        <Icons.Delete aria-hidden="true" />
                                        <span>
                                            {busyDelete
                                                ? "Deleting…"
                                                : `Delete ${selectedDeleteCount} memo${selectedDeleteCount === 1 ? "" : "s"}`}
                                        </span>
                                    </button>
                                    <span className="memo-board-mode-tag memo-stack-hint" role="note">
                                        Pick memos to delete
                                    </span>
                                </div>
                            </>
                        )}

                        {boardMode === "edit" && !isMultiDeleteMode && (
                            <>
                                <div className="memo-stack-wrap">
                                    {/* stack order (z-index), the older stepper in one stitched
                                        strip: ▲ bring forward · layer n / total · ▼ send backward */}
                                    <div
                                        className={`memo-stack-strip ${activeMemoId ? "" : "is-idle"}`}
                                        role="group"
                                        aria-label="Stacking order"
                                        data-tooltip={activeMemoId ? undefined : "Stacking order\nPick a memo to move it up or down the stack"}
                                    >
                                        <span className="memo-stack-icon" aria-hidden="true">
                                            <Icons.Stack />
                                        </span>
                                        <button
                                            type="button"
                                            className="memo-stack-step memo-stack-step--up"
                                            disabled={!activeMemoId}
                                            onClick={() => activeMemoId && bringMemoForward(activeMemoId)}
                                            aria-label="Bring memo forward"
                                            data-tooltip="Bring forward"
                                        >
                                            <Icons.DropdownArrow aria-hidden="true" />
                                        </button>
                                        <span className="memo-stack-index" aria-live="polite" aria-label={activeMemoId ? `Layer ${activeMemoOrderParts.current} of ${activeMemoOrderParts.total}` : "No memo picked"}>
                                            <b>{activeMemoOrderParts.current}</b>
                                            <small>/ {activeMemoId ? activeMemoOrderParts.total : memos.length}</small>
                                        </span>
                                        <button
                                            type="button"
                                            className="memo-stack-step memo-stack-step--down"
                                            disabled={!activeMemoId}
                                            onClick={() => activeMemoId && sendMemoBackward(activeMemoId)}
                                            aria-label="Send memo backward"
                                            data-tooltip="Send backward"
                                        >
                                            <Icons.DropdownArrow aria-hidden="true" />
                                        </button>
                                    </div>
                                    <span className="memo-board-mode-tag memo-stack-hint" role="note">
                                        <Icons.Drag aria-hidden="true" />
                                        Drag to move · pick one to turn, size or restack
                                    </span>
                                </div>
                                {activeMemo && isPictureKind(activeMemo.kind) && (
                                    <button
                                        type="button"
                                        className={`btn btn--secondary btn--icon memo-hdr-btn ${activeMemo.transform?.flipX ? "is-on" : ""}`}
                                        onClick={() => transformMemo(activeMemo._id, { flipX: !activeMemo.transform?.flipX })}
                                        aria-pressed={Boolean(activeMemo.transform?.flipX)}
                                        aria-label="Flip picture"
                                        data-tooltip="Flip"
                                    >
                                        <Icons.Flip aria-hidden="true" />
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="btn btn--secondary btn--icon memo-hdr-btn"
                                    disabled={!activeIsTransformed}
                                    onClick={() => activeMemo && transformMemo(activeMemo._id, { rotation: 0, scale: 1, flipX: false })}
                                    aria-label="Straighten and reset size"
                                    data-tooltip={"Reset\nStraight, normal size"}
                                >
                                    <Icons.Reset aria-hidden="true" />
                                </button>
                                <button type="button" className="btn btn--success memo-hdr-btn" onClick={handleDone}>
                                    <Icons.Confirm aria-hidden="true" />
                                    <span className="memo-hdr-label">Done</span>
                                </button>
                            </>
                        )}
                    </div>
                </div>

                <PinOptionModal
                    open={showPinOption}
                    onClose={() => setShowPinOption(false)}
                    onPick={handlePickKind}
                    available={["memo", "list", "image", "polaroid", "sticker"]}
                />

                <BoardStyleCard
                    open={showBoardStyle}
                    onClose={() => setShowBoardStyle(false)}
                    plateStyle={boardStyle.namePlateStyle}
                    frameStyle={boardStyle.frameStyle}
                    wallpaperStyle={boardStyle.wallpaperStyle}
                    onSave={handleBoardStyleSave}
                    isDark={isDark}
                />

                {/* ======================= CORK BOARD ======================= */}
                <DndContext
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                >
                    <div
                        className="memo-board-canvas"
                        ref={boardRef}
                    >
                        {/* a memo pushing on the edge: red string along that side */}
                        <BoardEdgeString hit={edgeHit} width={boardSize.width} height={boardSize.height} />

                        {loading && (
                            <div className="memo-board-loading">
                                Loading memos…
                            </div>
                        )}

                        {!loading && memos.length === 0 && (
                            <div className="memo-board-empty">
                                No memos yet. Click “Add” to get started.
                            </div>
                        )}

                        {!loading && memos.map((memo, index) => (
                            <DraggableMemoItem
                                key={memo._id}
                                memo={memo}
                                zIndex={index}
                                isEditMode={boardMode === "edit"}
                                isDeleteMode={isMultiDeleteMode}
                                isDeleteSelected={selectedMemoIds.has(memo._id)}
                                onDeleteModeSelect={toggleMemoDeleteSelection}
                                boardWidth={boardSize.width}
                                boardHeight={boardSize.height}
                                boundaryPadding={boardSize.boundaryPadding}
                            />
                        ))}
                    </div>
                </DndContext>
            </div>

            {isPhone ? (
                <MobileBottomNav
                    active="memo"
                    expanded={isBottomNavExpanded}
                    onExpandedChange={setIsBottomNavExpanded}
                    onMemo={() => window.scrollTo({ top: 0 })}
                    onTodo={() => navigate("/")}
                    onPlanner={() => navigate("/", { state: { mobilePage: 1 } })}
                    onStats={() => navigate("/", { state: { mobilePage: 3 } })}
                />
            ) : null}
        </div>
    );
};

export default MemoBoardPage;
