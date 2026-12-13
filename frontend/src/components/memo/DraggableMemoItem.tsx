// ============================================================================
// DraggableMemoItem.tsx
// Single draggable memo card (frontend-only, pin-centered positioning)
// ============================================================================

import React from "react";
import { useDraggable } from "@dnd-kit/core";

import type { Memo } from "../../api/memoApi";
import { getMemoCategoryIconKey, isPictureKind } from "../../utils/memoUtils/memoUtils";
import MemoCardBaseOverlay from "../../styles/MemoCardBaseOverlay";
import { CATEGORY_LABELS, type TaskCategory } from "../../utils/taskUtils";
import { useMemoContext } from "../../context/MemoContext";
import { clampPinTransform } from "../../utils/memoUtils/clampPinTransform";
import { Icons } from "../../styles/iconLibrary";
import "./DraggableMemoItem.css";
import { resolveUploadUrl } from "../../utils/uploadUrl";

// ------------------------------ LIMITS --------------------------------------
const MIN_SCALE = 0.6;
const MAX_SCALE = 1.8;


// ------------------------------ TYPES ---------------------------------------
interface DraggableMemoItemProps {
    memo: Memo;
    zIndex: number;
    isEditMode: boolean;
    isDeleteMode?: boolean;
    isDeleteSelected?: boolean;
    onDeleteModeSelect?: (memoId: string) => void;
    boardWidth: number;
    boardHeight: number;
    boundaryPadding: number;
}

// ============================================================================
// COMPONENT
// ============================================================================
const DraggableMemoItem: React.FC<DraggableMemoItemProps> = ({
    memo,
    zIndex,
    isEditMode,
    isDeleteMode = false,
    isDeleteSelected = false,
    onDeleteModeSelect,
    boardWidth,
    boardHeight,
    boundaryPadding,
}) => {
    const {
        activeMemoId,
        setActiveMemoId,
        setIsMemoAtEdge,
        boardMode,
        openModal,
        transformMemo,
        setEdgeHit,
    } = useMemoContext();

    // ------------------------------------------------------------------------
    // DND-KIT HOOK
    // ------------------------------------------------------------------------
    const {
        setNodeRef,
        listeners,
        attributes,
        transform,
        isDragging,
    } = useDraggable({
        id: memo._id,
    });

    const wrapperRef = React.useRef<HTMLDivElement | null>(null);
    const [pinOffsets, setPinOffsets] = React.useState({
        x: 110,
        y: 12,
    });

    // ------------------------------------------------------------------------
    // PIN-CENTER OFFSETS (MUST MATCH CSS)
    // ------------------------------------------------------------------------
    React.useLayoutEffect(() => {
        if (!wrapperRef.current) return;

        const measureOffsets = () => {
            const overlay = wrapperRef.current?.querySelector(".memo-card-overlay") as HTMLElement | null;
            const pin = wrapperRef.current?.querySelector(".memo-pin") as HTMLElement | null;

            if (!overlay || !pin) return;

            // layout units (offset*), so rotate / resize don't change them
            setPinOffsets({
                x: pin.offsetLeft + pin.offsetWidth / 2,
                y: pin.offsetTop + pin.offsetHeight / 2,
            });
        };

        measureOffsets();

        const overlay = wrapperRef.current.querySelector(".memo-card-overlay") as HTMLElement | null;
        if (!overlay) return;

        const resizeObserver = new ResizeObserver(measureOffsets);
        resizeObserver.observe(overlay);
        window.addEventListener("resize", measureOffsets);

        return () => {
            resizeObserver.disconnect();
            window.removeEventListener("resize", measureOffsets);
        };
    }, []);

    // ------------------------------------------------------------------------
    // POSITION CALCULATION (PIN IS SOURCE OF TRUTH)
    // ------------------------------------------------------------------------
    // Stored xPct / yPct represent the PIN CENTER on the board
    const pinX = (memo.position.xPct / 100) * boardWidth;
    const pinY = (memo.position.yPct / 100) * boardHeight;

    // Convert pin-center → card top-left
    const leftPx = pinX - pinOffsets.x;
    const topPx = pinY - pinOffsets.y;

    // ------------------------------------------------------------------------
    // LIVE DRAG CLAMP (PIN-BASED, FRONTEND ONLY)
    // ------------------------------------------------------------------------
    let clampedTransform = transform;
    let isAtEdge = false;
    let edgeResult: ReturnType<typeof clampPinTransform> | null = null;

    if (transform) {
        const result = clampPinTransform({
            transformX: transform.x,
            transformY: transform.y,
            pinX,
            pinY,
            boardWidth,
            boardHeight,
            boundaryPadding,
        });

        clampedTransform = result.transform;
        isAtEdge = result.isClamped;
        edgeResult = result;
    }

    // tell the board where this memo pushes on its edge (the red string)
    const hitPinX = edgeResult ? Math.round(pinX + edgeResult.transform.x) : 0;
    const hitPinY = edgeResult ? Math.round(pinY + edgeResult.transform.y) : 0;
    const hitEdges = edgeResult?.edges;
    const hitKey = hitEdges && isAtEdge
        ? `${+hitEdges.left}${+hitEdges.right}${+hitEdges.top}${+hitEdges.bottom}`
        : "";
    const overX = Math.round(edgeResult?.overshoot.x ?? 0);
    const overY = Math.round(edgeResult?.overshoot.y ?? 0);
    const wasDraggingRef = React.useRef(false);

    React.useEffect(() => {
        if (!isEditMode) return;
        if (isDragging) {
            wasDraggingRef.current = true;
            setEdgeHit(
                hitKey && hitEdges
                    ? { edges: hitEdges, pinX: hitPinX, pinY: hitPinY, overshootX: overX, overshootY: overY }
                    : null
            );
        } else if (wasDraggingRef.current) {
            wasDraggingRef.current = false;
            setEdgeHit(null);
        }
        // hitEdges is described by hitKey
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isEditMode, isDragging, hitKey, hitPinX, hitPinY, overX, overY, setEdgeHit]);

    React.useEffect(() => {
        if (!isEditMode) return;
        setIsMemoAtEdge(isAtEdge);
    }, [isAtEdge, isEditMode, setIsMemoAtEdge]);

    // ------------------------------------------------------------------------
    // STYLE
    // ------------------------------------------------------------------------
    const style: React.CSSProperties = {
        position: "absolute",
        left: leftPx,
        top: topPx,
        zIndex,
        transform: clampedTransform
            ? `translate3d(${clampedTransform.x}px, ${clampedTransform.y}px, 0)`
            : undefined,
    };

    // -----------------------------------------------------------------------------
    // CLICK → OPEN VIEW MEMO MODAL (VIEW MODE ONLY)
    // -----------------------------------------------------------------------------
    const handleMemoClick = () => {
        if (isDeleteMode) {
            onDeleteModeSelect?.(memo._id);
            return;
        }

        // Edit mode is reserved for dragging / repositioning.
        if (boardMode !== "view") return;

        openModal("view", memo._id);
    };

    // ------------------------------------------------------------------------
    // RENDER
    // ------------------------------------------------------------------------
    const CategoryIcon = Icons[getMemoCategoryIconKey(memo.category)];

    // ------------------------------------------------------------------------
    // ROTATE / RESIZE / FLIP (EDIT MODE), ALL AROUND THE PIN
    // ------------------------------------------------------------------------
    const rotation = memo.transform?.rotation ?? 0;
    const scale = memo.transform?.scale ?? 1;
    const flipX = Boolean(memo.transform?.flipX) && isPictureKind(memo.kind);
    const isActive = !isDeleteMode && activeMemoId === memo._id;
    const showHandles = isEditMode && isActive && !isDragging;

    /** the pin's centre on screen (it never moves while turning or sizing) */
    const pinCentre = () => {
        const pin = wrapperRef.current?.querySelector(".memo-pin") as HTMLElement | null;
        const rect = pin?.getBoundingClientRect();
        return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : null;
    };

    /** follow the pointer until it's let go (the board cursor stays the handle's) */
    const trackPointer = (event: React.PointerEvent, cursorClass: string, onMove: (ev: PointerEvent) => void) => {
        event.preventDefault();
        event.stopPropagation(); // not a drag of the whole memo
        document.body.classList.add(cursorClass);
        const up = () => {
            document.body.classList.remove(cursorClass);
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", up);
            window.removeEventListener("pointercancel", up);
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", up);
    };

    // turn: snaps every 15°, Shift turns freely
    const startRotate = (event: React.PointerEvent) => {
        const c = pinCentre();
        if (!c) return;
        const angleOf = (x: number, y: number) => (Math.atan2(y - c.y, x - c.x) * 180) / Math.PI;
        const start = angleOf(event.clientX, event.clientY);
        const base = rotation;
        trackPointer(event, "memo-cursor-rotating", (ev) => {
            let next = base + angleOf(ev.clientX, ev.clientY) - start;
            next = ((((next + 180) % 360) + 360) % 360) - 180;
            next = ev.shiftKey ? Math.round(next) : Math.round(next / 15) * 15;
            if (next === -180) next = 180;
            transformMemo(memo._id, { rotation: next });
        });
    };

    // size: by the pointer's distance from the pin, 60%–180%
    const startResize = (event: React.PointerEvent) => {
        const c = pinCentre();
        if (!c) return;
        const startDist = Math.max(20, Math.hypot(event.clientX - c.x, event.clientY - c.y));
        const base = scale;
        trackPointer(event, "memo-cursor-resizing", (ev) => {
            const dist = Math.hypot(ev.clientX - c.x, ev.clientY - c.y);
            const next = Math.min(MAX_SCALE, Math.max(MIN_SCALE, (base * dist) / startDist));
            transformMemo(memo._id, { scale: Math.round(next * 100) / 100 });
        });
    };

    const modeClass = isDeleteMode ? "is-delete-mode" : isEditMode ? "is-edit-mode" : "is-view-mode";

    return (
        <div
            ref={(node) => {
                wrapperRef.current = node;
                setNodeRef(node);
            }}
            className={`memo-drag-wrapper ${modeClass} ${isDragging ? "is-dragging" : ""} ${isActive ? "is-active" : ""}`}
            style={style}
            {...(isEditMode ? listeners : {})}
            {...(isEditMode ? attributes : {})}
            onClick={handleMemoClick}
            onMouseDown={(e) => {
                // UI-only selection (no backend intent)
                if (!isEditMode) return;
                if (e.button !== 0) return; // left-click only
                setActiveMemoId(memo._id);
            }}
        >
            <div
                className="memo-transform"
                style={
                    {
                        transformOrigin: `${pinOffsets.x}px ${pinOffsets.y}px`,
                        transform: `rotate(${rotation}deg) scale(${flipX ? -scale : scale}, ${scale})`,
                        "--memo-scale": scale,
                    } as React.CSSProperties
                }
            >
                <MemoCardBaseOverlay
                    title={memo.title}
                    content={memo.content}
                    listItems={memo.kind === "list" ? memo.listItems ?? [] : undefined}
                    imageSrc={isPictureKind(memo.kind) ? resolveUploadUrl(memo.imageUrl) : undefined}
                    imageAspect={memo.imageAspect ?? 1}
                    pictureKind={memo.kind === "polaroid" || memo.kind === "sticker" ? memo.kind : "image"}
                    captionColor={memo.captionColor}
                    categoryIcon={<CategoryIcon />}
                    categoryLabel={CATEGORY_LABELS[memo.category as TaskCategory] ?? memo.category}
                    createdAt={memo.createdAt}
                    tiltSeed={memo._id}
                    containerColor={memo.containerColor}
                    pinColor={memo.pinColor}
                    isActive={isActive}
                    isDeleteSelected={isDeleteSelected}
                    isAtEdge={isEditMode && isAtEdge}
                />

                {showHandles && (
                    <>
                        <span className="memo-handle-stem" aria-hidden="true" />
                        <button
                            type="button"
                            className="memo-handle memo-handle--rotate"
                            onPointerDown={startRotate}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Rotate (now ${rotation}°). Drag; hold Shift to turn freely`}
                            data-tooltip={`Rotate · ${rotation}°`}
                        >
                            <Icons.Rotate aria-hidden="true" />
                        </button>
                        <button
                            type="button"
                            className="memo-handle memo-handle--resize"
                            onPointerDown={startResize}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Resize (now ${Math.round(scale * 100)}%). Drag`}
                            data-tooltip={`Size · ${Math.round(scale * 100)}%`}
                        >
                            <svg viewBox="0 0 12 12" aria-hidden="true">
                                <path d="M3 9L9 3M6 9.5L9.5 6" />
                            </svg>
                        </button>
                    </>
                )}
            </div>
        </div>
    );
};

export default DraggableMemoItem;
