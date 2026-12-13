// ============================================================================
// ProfilePictureCropModal.tsx: crop a new profile photo, on a flash card (the
// small-modal standard in design-system/modals.css), opened from User
// Settings. Drag the photo (or use the arrow keys), zoom with the slider, the
// − / + buttons or the mouse wheel; the circle is what's saved (512 px).
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icons } from "../../../styles/iconLibrary";
import "./ProfilePictureCropModal.css";

interface Props {
    imageSrc: string;
    onClose: () => void;
    onSave: (file: File) => Promise<void> | void;
}

const VIEWPORT_SIZE = 220; // the crop circle, px (fixed: the maths below uses it)
const ZOOM_MIN = 1;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.1;
const OUTPUT_SIZE = 512;

const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, value));

const ProfilePictureCropModal = ({ imageSrc, onClose, onSave }: Props) => {
    const imgRef = useRef<HTMLImageElement | null>(null);
    const [imageSize, setImageSize] = useState({ width: 1, height: 1 });
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const viewportRef = useRef<HTMLDivElement | null>(null);
    const zoomBy = (delta: number) => setZoom((z) => clamp(Math.round((z + delta) * 100) / 100, ZOOM_MIN, ZOOM_MAX));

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

    // the mouse wheel zooms (non-passive, so the page doesn't scroll)
    useEffect(() => {
        const el = viewportRef.current;
        if (!el) return;
        const onWheel = (event: WheelEvent) => {
            event.preventDefault();
            zoomBy(event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP);
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    }, []);
    const dragStartRef = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);

    useEffect(() => {
        setZoom(1);
        setOffset({ x: 0, y: 0 });
    }, [imageSrc]);

    const baseScale = useMemo(
        () => Math.max(VIEWPORT_SIZE / imageSize.width, VIEWPORT_SIZE / imageSize.height),
        [imageSize.height, imageSize.width]
    );

    const totalScale = baseScale * zoom;
    const displayWidth = imageSize.width * totalScale;
    const displayHeight = imageSize.height * totalScale;

    const getBounds = () => ({
        x: Math.max(0, (displayWidth - VIEWPORT_SIZE) / 2),
        y: Math.max(0, (displayHeight - VIEWPORT_SIZE) / 2),
    });

    const clampOffset = (nextX: number, nextY: number) => {
        const bounds = getBounds();
        return {
            x: clamp(nextX, -bounds.x, bounds.x),
            y: clamp(nextY, -bounds.y, bounds.y),
        };
    };

    useEffect(() => {
        setOffset((current) => clampOffset(current.x, current.y));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [zoom, imageSize.width, imageSize.height]);

    useEffect(() => {
        if (!isDragging) return;

        const handlePointerMove = (event: PointerEvent) => {
            const dragStart = dragStartRef.current;
            if (!dragStart) return;

            const nextX = dragStart.startX + (event.clientX - dragStart.x);
            const nextY = dragStart.startY + (event.clientY - dragStart.y);
            setOffset(clampOffset(nextX, nextY));
        };

        const handlePointerUp = () => {
            dragStartRef.current = null;
            setIsDragging(false);
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerup", handlePointerUp);

        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerup", handlePointerUp);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isDragging, displayWidth, displayHeight]);

    const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        dragStartRef.current = {
            x: event.clientX,
            y: event.clientY,
            startX: offset.x,
            startY: offset.y,
        };
        setIsDragging(true);
        event.currentTarget.setPointerCapture(event.pointerId);
    };

    // arrow keys nudge the photo (Shift: further)
    const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const step = event.shiftKey ? 20 : 5;
        const moves: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0],
            ArrowRight: [step, 0],
            ArrowUp: [0, -step],
            ArrowDown: [0, step],
        };
        const move = moves[event.key];
        if (event.key === "+" || event.key === "=") zoomBy(ZOOM_STEP);
        else if (event.key === "-") zoomBy(-ZOOM_STEP);
        else if (!move) return;
        event.preventDefault();
        if (move) setOffset((o) => clampOffset(o.x + move[0], o.y + move[1]));
    };

    const reset = () => {
        setZoom(1);
        setOffset({ x: 0, y: 0 });
    };

    const handleSave = async () => {
        if (!imgRef.current) return;
        setIsSaving(true);
        setErrorMsg(null);

        try {
            const canvas = document.createElement("canvas");
            canvas.width = OUTPUT_SIZE;
            canvas.height = OUTPUT_SIZE;
            const ctx = canvas.getContext("2d");
            if (!ctx) throw new Error("Canvas is not supported in this browser");

            const scaleFactor = OUTPUT_SIZE / VIEWPORT_SIZE;
            const drawWidth = imageSize.width * totalScale * scaleFactor;
            const drawHeight = imageSize.height * totalScale * scaleFactor;
            const drawX = OUTPUT_SIZE / 2 - drawWidth / 2 + offset.x * scaleFactor;
            const drawY = OUTPUT_SIZE / 2 - drawHeight / 2 + offset.y * scaleFactor;

            ctx.clearRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
            ctx.save();
            ctx.beginPath();
            ctx.arc(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
            ctx.closePath();
            ctx.clip();
            ctx.drawImage(imgRef.current, drawX, drawY, drawWidth, drawHeight);
            ctx.restore();

            const blob = await new Promise<Blob | null>((resolve) =>
                canvas.toBlob(resolve, "image/png", 0.95)
            );

            if (!blob) throw new Error("Failed to prepare the cropped image");

            const file = new File([blob], "profile-picture.png", { type: "image/png" });
            await onSave(file);
        } catch (err) {
            console.error("[ProfilePictureCropModal] Save failed:", err);
            setErrorMsg("Couldn't save the photo. Try again.");
        } finally {
            setIsSaving(false);
        }
    };

    return createPortal(
        <div className="photo-crop-overlay" onMouseDown={() => !isSaving && !isDragging && onClose()}>
            <div
                className="flash-card flash-card--ruled photo-crop-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="photo-crop-title"
                onMouseDown={(event) => event.stopPropagation()}
            >
                <header className="flash-card-head">
                    <h3 id="photo-crop-title" className="flash-card-title">
                        <Icons.User aria-hidden="true" />
                        <span>Crop your photo</span>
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

                <p className="photo-crop-hint">Drag to move it, zoom to fit. The circle is what others see.</p>

                {/* the photo, pinned on the card with washi tape; the circle is the crop */}
                <div className="photo-crop-stage">
                    <span className="photo-crop-tape" aria-hidden="true" />
                    <div
                        ref={viewportRef}
                        className={`photo-crop-viewport ${isDragging ? "dragging" : ""}`}
                        onPointerDown={handlePointerDown}
                        onKeyDown={handleKeyDown}
                        tabIndex={0}
                        role="img"
                        aria-label="Photo crop: drag, or use the arrow keys to move and + / − to zoom"
                    >
                        <img
                            ref={imgRef}
                            src={imageSrc}
                            alt=""
                            draggable={false}
                            className="photo-crop-image"
                            onLoad={(event) => {
                                setImageSize({
                                    width: event.currentTarget.naturalWidth || 1,
                                    height: event.currentTarget.naturalHeight || 1,
                                });
                            }}
                            style={{
                                width: `${imageSize.width}px`,
                                height: `${imageSize.height}px`,
                                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px)) scale(${totalScale})`,
                            }}
                        />
                    </div>
                </div>

                {/* zoom: − [slider] + , and a reset */}
                <div className="photo-crop-zoom">
                    <button type="button" className="btn btn--secondary btn--icon" onClick={() => zoomBy(-ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} aria-label="Zoom out" data-tooltip="Zoom out">
                        <Icons.Minus />
                    </button>
                    <input
                        id="photo-crop-zoom"
                        type="range"
                        min={ZOOM_MIN}
                        max={ZOOM_MAX}
                        step="0.01"
                        value={zoom}
                        onChange={(event) => setZoom(Number(event.target.value))}
                        aria-label="Zoom"
                        style={{ "--zoom-fill": `${((zoom - ZOOM_MIN) / (ZOOM_MAX - ZOOM_MIN)) * 100}%` } as React.CSSProperties}
                    />
                    <button type="button" className="btn btn--secondary btn--icon" onClick={() => zoomBy(ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} aria-label="Zoom in" data-tooltip="Zoom in">
                        <Icons.Add />
                    </button>
                    <button type="button" className="btn btn--ghost btn--icon" onClick={reset} disabled={zoom === 1 && offset.x === 0 && offset.y === 0} aria-label="Reset" data-tooltip="Reset">
                        <Icons.Reset />
                    </button>
                </div>

                {errorMsg && (
                    <p className="field-message field-message--danger photo-crop-error" role="alert">
                        {errorMsg}
                    </p>
                )}

                <div className="flash-card-foot">
                    <button type="button" className="btn btn--ghost" onClick={onClose} disabled={isSaving}>
                        <span>Cancel</span>
                    </button>
                    <button type="button" className="btn btn--primary" onClick={handleSave} disabled={isSaving}>
                        <Icons.Confirm aria-hidden="true" />
                        <span>{isSaving ? "Saving..." : "Use this photo"}</span>
                    </button>
                </div>
            </div>
        </div>,
        document.body
    );
};

export default ProfilePictureCropModal;
