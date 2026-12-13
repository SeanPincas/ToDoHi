// ============================================================================
// AddImageModal.tsx: "Add Image" / "Edit Image" and "Add Polaroid" / "Edit
// Polaroid" on a spiral notebook page (like Add Memo). A polaroid is the same
// page with the shape locked to a square and a Caption (written on the
// photo's white strip) in place of the Title. While framing, the photo sits
// in the polaroid itself: a white frame with the deep strip below, the
// caption written live on it in the chosen marker colour. Two formats:
// Classic (square photo) and Mini (3:4 portrait photo). A sticker is the same page
// for PNG pictures only (their see-through parts are kept), saved as PNG.
//   Add:  choose (or drop) a picture, pick its shape (Original, Square,
//         Landscape 4:3, Portrait 3:4), drag it to frame it, zoom with the
//         slider or the mouse wheel; the framed part is what's pinned
//         (long side ≤ 1600 px; PNG stays PNG, the rest become JPEG).
//   Edit: the picture stays; its title and pin colour change.
// Title is optional (it's the picture's description for screen readers).
// Pictures per board: 12 (account), 5 (guest).
// ============================================================================

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useMemoContext } from "../../context/MemoContext";
import { useToast } from "../../context/ToastContext";
import { useAuthContext } from "../../context/AuthContext";
import { modalOverlayStyle } from "../../styles/modalStyles";
import { Icons } from "../../styles/iconLibrary";
import { capitalizeFirst } from "../../utils/textCase";
import {
    MEMO_TITLE_MAX_LENGTH,
    memoPinColors,
    getDefaultMemoPinColor,
    isPictureKind,
    POLAROID_MARKERS,
    DEFAULT_POLAROID_MARKER,
} from "../../utils/memoUtils/memoUtils";
import { resolveUploadUrl } from "../../utils/uploadUrl";

import "../todo/AddTaskModal.css"; // the shared spiral-page form rows (.add-task-page)
import "./AddMemoModal.css";
import "./AddImageModal.css";
import { apiErrorMessage } from "../../utils/apiError";

const POLAROID_CAPTION_MAX = 40; // it has to fit the photo's white strip
const LIMIT_USER = 12;
const LIMIT_GUEST = 5;
const MAX_BYTES = 8 * 1024 * 1024;
// pictures never show bigger than this on the board; keeps each one small
// (they are stored in the database)
const OUTPUT_LONG_SIDE = 1200;
const ZOOM_MAX = 3;
const ACCEPT = ["image/jpeg", "image/png", "image/webp", "image/gif"];

type Shape = "original" | "square" | "landscape" | "portrait";
const POLAROID_SHAPES: { id: Shape; label: string }[] = [
    { id: "square", label: "Classic" },
    { id: "portrait", label: "Mini" },
];
// the polaroid's frame around the photo while framing (px)
const POLAROID_SIDE = 12;
const POLAROID_STRIP = 54;

const SHAPES: { id: Shape; label: string }[] = [
    { id: "original", label: "Original" },
    { id: "square", label: "Square" },
    { id: "landscape", label: "Landscape" },
    { id: "portrait", label: "Portrait" },
];

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** while framing a polaroid: the photo inside its white frame, the caption
    written live on the strip below in the chosen marker */
const PolaroidWrap: React.FC<{ on: boolean; caption: string; marker: string; width: number; children: React.ReactNode }> = ({
    on,
    caption,
    marker,
    width,
    children,
}) =>
    on ? (
        <div className="add-polaroid" style={{ "--marker": marker, width: width + 2 * POLAROID_SIDE } as React.CSSProperties}>
            {children}
            <span className="add-polaroid-strip">{caption || <em>Your caption</em>}</span>
        </div>
    ) : (
        <>{children}</>
    );

const AddImageModal: React.FC = () => {
    const { activeModal, activeModalData, activeMemoId, memos, closeModal, addImageMemo, updateMemoContent } = useMemoContext();
    const { user } = useAuthContext();
    const toast = useToast();

    const isEdit = activeModal === "edit";
    const editing = isEdit ? memos.find((m) => m._id === activeMemoId) ?? null : null;
    const addKind = activeModalData?.kind;
    const open = (activeModal === "add" && isPictureKind(addKind)) || (isEdit && isPictureKind(editing?.kind));
    const pictureKind = editing ? editing.kind : addKind;
    const isPolaroid = pictureKind === "polaroid";
    const isSticker = pictureKind === "sticker";
    const noun = isPolaroid ? "Polaroid" : isSticker ? "Sticker" : "Image";
    const accept = isSticker ? ["image/png"] : ACCEPT;
    const captionMax = isPolaroid ? POLAROID_CAPTION_MAX : MEMO_TITLE_MAX_LENGTH;

    const limit = user?.isGuest ? LIMIT_GUEST : LIMIT_USER;
    const used = memos.filter((m) => isPictureKind(m.kind)).length;
    const full = !editing && used >= limit;

    const [title, setTitle] = useState("");
    const [pinColor, setPinColor] = useState<string>(getDefaultMemoPinColor());
    const [captionColor, setCaptionColor] = useState<string>(DEFAULT_POLAROID_MARKER);
    const [file, setFile] = useState<File | null>(null);
    const [src, setSrc] = useState("");
    const [natural, setNatural] = useState({ w: 1, h: 1 });
    const [shape, setShape] = useState<Shape>("original");
    const [zoom, setZoom] = useState(1);
    const [offset, setOffset] = useState({ x: 0, y: 0 });
    const [isDropping, setIsDropping] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);
    const [box, setBox] = useState({ w: 0, h: 0 });

    const boxRef = useRef<HTMLDivElement | null>(null);
    const frameRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
    const minZoomRef = useRef(1);

    // fresh each time it opens
    useEffect(() => {
        if (!open) return;
        setTitle(editing?.title ?? "");
        setPinColor(editing?.pinColor ?? getDefaultMemoPinColor());
        setCaptionColor(editing?.captionColor ?? DEFAULT_POLAROID_MARKER);
        setFile(null);
        setSrc("");
        setShape(isPolaroid ? "square" : "original");
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        setErrorMsg(null);
        setLoading(false);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, editing?._id]);

    // let go of the chosen file's preview URL
    useEffect(() => () => {
        if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    }, [src]);

    // Escape closes
    useEffect(() => {
        if (!open) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            event.stopPropagation();
            if (!loading) closeModal();
        };
        window.addEventListener("keydown", onKey, true);
        return () => window.removeEventListener("keydown", onKey, true);
    }, [open, loading, closeModal]);

    // the space the crop frame may use
    useLayoutEffect(() => {
        const el = boxRef.current;
        if (!el) return;
        const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight });
        measure();
        const ro = new ResizeObserver(measure);
        ro.observe(el);
        return () => ro.disconnect();
    }, [open, src]);

    // ---- the crop frame -----------------------------------------------------
    const aspect = useMemo(() => {
        if (isPolaroid) return shape === "portrait" ? 3 / 4 : 1;
        if (shape === "square") return 1;
        if (shape === "landscape") return 4 / 3;
        if (shape === "portrait") return 3 / 4;
        return clamp(natural.w / natural.h, 0.4, 2.5);
    }, [shape, natural, isPolaroid]);

    const frame = useMemo(() => {
        const pad = 16;
        // a polaroid's frame and strip take room around the photo
        const W = Math.max(40, box.w - pad - (isPolaroid ? 2 * POLAROID_SIDE : 0));
        const H = Math.max(40, box.h - pad - (isPolaroid ? POLAROID_SIDE + POLAROID_STRIP : 0));
        return aspect >= W / H ? { w: W, h: W / aspect } : { w: H * aspect, h: H };
    }, [box, aspect, isPolaroid]);

    // zoom 1 = the picture fills the frame (cover); below 1 it shrinks to fit
    // wholly inside (contain), which is where a new picture starts
    const coverScale = Math.max(frame.w / natural.w, frame.h / natural.h);
    const minZoom = Math.min(1, Math.min(frame.w / natural.w, frame.h / natural.h) / coverScale);
    const scale = coverScale * zoom;
    // the picture can move until its edge meets the frame's (or, when it's
    // smaller than the frame, until it touches the frame's edge)
    const limits = {
        x: Math.abs(natural.w * scale - frame.w) / 2,
        y: Math.abs(natural.h * scale - frame.h) / 2,
    };
    minZoomRef.current = minZoom;
    const clampOffset = (x: number, y: number) => ({ x: clamp(x, -limits.x, limits.x), y: clamp(y, -limits.y, limits.y) });

    // a new picture, or a new shape: start with the whole picture fitted in
    useEffect(() => {
        setZoom(minZoom);
        setOffset({ x: 0, y: 0 });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [src, aspect, natural.w, natural.h]);

    // keep the picture inside its limits as the zoom / frame change
    useEffect(() => {
        setOffset((o) => clampOffset(o.x, o.y));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [zoom, aspect, frame.w, frame.h, natural.w, natural.h]);

    // the mouse wheel zooms (non-passive, so the page doesn't scroll)
    useEffect(() => {
        const el = frameRef.current;
        if (!el) return;
        const onWheel = (event: WheelEvent) => {
            event.preventDefault();
            setZoom((z) => clamp(Math.round((z + (event.deltaY < 0 ? 0.1 : -0.1)) * 100) / 100, minZoomRef.current, ZOOM_MAX));
        };
        el.addEventListener("wheel", onWheel, { passive: false });
        return () => el.removeEventListener("wheel", onWheel);
    }, [src]);

    if (!open) return null;

    const handleClose = () => {
        if (!loading) closeModal();
    };

    // ---- choosing a picture -------------------------------------------------
    const takeFile = (picked?: File | null) => {
        if (!picked) return;
        if (!accept.includes(picked.type)) {
            setErrorMsg(isSticker ? "Stickers must be PNG pictures (they keep the see-through parts)." : "Pictures must be JPG, PNG, WebP or GIF.");
            return;
        }
        if (picked.size > MAX_BYTES) {
            setErrorMsg("That picture is over 8 MB.");
            return;
        }
        setErrorMsg(null);
        setFile(picked);
        setSrc(URL.createObjectURL(picked));
        setShape(isPolaroid ? "square" : "original");
        setZoom(1);
        setOffset({ x: 0, y: 0 });
    };

    const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
        if (event.button !== 0) return;
        drag.current = { x: event.clientX, y: event.clientY, ox: offset.x, oy: offset.y };
        event.currentTarget.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
        const d = drag.current;
        if (!d) return;
        setOffset(clampOffset(d.ox + event.clientX - d.x, d.oy + event.clientY - d.y));
    };
    const onPointerUp = () => {
        drag.current = null;
    };
    const onFrameKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
        const step = event.shiftKey ? 20 : 5;
        const moves: Record<string, [number, number]> = {
            ArrowLeft: [step, 0],
            ArrowRight: [-step, 0],
            ArrowUp: [0, step],
            ArrowDown: [0, -step],
        };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        setOffset((o) => clampOffset(o.x + move[0], o.y + move[1]));
    };

    // ---- the framed part, as a file ------------------------------------------
    const cropToBlob = (): Promise<{ blob: Blob; name: string; aspect: number }> =>
        new Promise((resolve, reject) => {
            const img = imgRef.current;
            if (!img || !file) return reject(new Error("No picture"));
            // output: the frame at the picture's own resolution (long side ≤ 1200)
            const perFramePx = Math.min(1 / scale, OUTPUT_LONG_SIDE / Math.max(frame.w, frame.h));
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(1, Math.round(frame.w * perFramePx));
            canvas.height = Math.max(1, Math.round(frame.h * perFramePx));
            const ctx = canvas.getContext("2d");
            if (!ctx) return reject(new Error("No canvas"));
            const png = file.type === "image/png" || isSticker;
            // zoomed out, the frame's empty edges are white (or see-through for PNG)
            if (!png) {
                ctx.fillStyle = "#ffffff";
                ctx.fillRect(0, 0, canvas.width, canvas.height);
            }
            ctx.imageSmoothingQuality = "high";
            const dw = natural.w * scale * perFramePx;
            const dh = natural.h * scale * perFramePx;
            const dx = (frame.w / 2 + offset.x) * perFramePx - dw / 2;
            const dy = (frame.h / 2 + offset.y) * perFramePx - dh / 2;
            ctx.drawImage(img, dx, dy, dw, dh);
            // (a sticker's white border is drawn when it's shown: utils/stickerOutline.ts)
            const output = canvas;
            output.toBlob(
                (blob) =>
                    blob
                        ? resolve({ blob, name: png ? "picture.png" : "picture.jpg", aspect: output.width / output.height })
                        : reject(new Error("No blob")),
                png ? "image/png" : "image/jpeg",
                0.88
            );
        });

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setErrorMsg(null);
        if (editing) {
            setLoading(true);
            try {
                await updateMemoContent(editing._id, {
                    title: title.trim(),
                    category: editing.category,
                    pinColor,
                    containerColor: editing.containerColor,
                    ...(isPolaroid ? { captionColor } : {}),
                });
                closeModal();
                toast.success(`${noun} saved`);
            } catch (err) {
                console.error(`[AddImageModal] Failed saving the ${noun.toLowerCase()}:`, err);
                setErrorMsg(apiErrorMessage(err, `Couldn't save the ${noun.toLowerCase()}. Try again.`));
                setLoading(false);
            }
            return;
        }
        if (full) {
            setErrorMsg(`You've pinned ${limit} pictures. Delete one to add another.`);
            return;
        }
        if (!file) {
            setErrorMsg("Choose a picture to pin.");
            return;
        }
        setLoading(true);
        try {
            const { blob, name, aspect: outputAspect } = await cropToBlob();
            const form = new FormData();
            form.append("image", blob, name);
            form.append("kind", isPolaroid ? "polaroid" : isSticker ? "sticker" : "image");
            form.append("title", title.trim());
            form.append("pinColor", pinColor);
            if (isPolaroid) form.append("captionColor", captionColor);
            form.append("aspect", String(Math.round(outputAspect * 1000) / 1000));
            await addImageMemo(form);
            closeModal();
            toast.success(`${noun} pinned`, "It's on the board. Drag it where you want it.");
        } catch (err) {
            console.error(`[AddImageModal] Failed pinning the ${noun.toLowerCase()}:`, err);
            setErrorMsg(apiErrorMessage(err, `Couldn't pin the ${noun.toLowerCase()}. Try again.`));
            setLoading(false);
        }
    };

    const savedSrc = editing ? resolveUploadUrl(editing.imageUrl) : "";

    return (
        <div className="todo-modal-overlay" style={modalOverlayStyle} onMouseDown={handleClose}>
            <div
                className="spiral-page ruled-paper rule-scope add-task-page add-memo-page add-image-page"
                role="dialog"
                aria-modal="true"
                aria-labelledby="add-image-title"
                style={{ "--spiral-rows": (src && !editing ? 23 : 21) + (isPolaroid ? 3 : 0) } as React.CSSProperties}
                onMouseDown={(e) => e.stopPropagation()}
            >
                <header className="spiral-page-head">
                    <h3 id="add-image-title" className="spiral-page-title">
                        {isPolaroid ? (
                            <Icons.Camera aria-hidden="true" />
                        ) : isSticker ? (
                            <Icons.Sticker aria-hidden="true" />
                        ) : (
                            <Icons.Image aria-hidden="true" />
                        )}
                        <span>
                            {editing ? "Edit" : "Add"} {noun}
                        </span>
                    </h3>
                    <button type="button" className="btn btn--secondary btn--icon spiral-page-close" onClick={handleClose} aria-label="Close" data-tooltip="Close">
                        <Icons.Close />
                    </button>
                </header>

                <form className="add-task-form" onSubmit={handleSubmit} noValidate>
                    {/* PICTURE */}
                    <div className="field">
                        <div className="field-label-row add-memo-label-row">
                            <span className="field-label" id="add-image-picture-label">Picture{editing ? "" : " *"}</span>
                            <small className={`add-memo-count ${full ? "is-full" : ""}`}>
                                {editing ? "" : `${used} of ${limit} pictures pinned`}
                            </small>
                        </div>

                        <div
                            ref={boxRef}
                            className={`add-image-box field-box ${isDropping ? "is-dropping" : ""} ${src || savedSrc ? "has-picture" : ""} ${isSticker ? "is-sticker" : ""}`}
                            onDragOver={(e) => {
                                if (editing || full) return;
                                e.preventDefault();
                                setIsDropping(true);
                            }}
                            onDragLeave={() => setIsDropping(false)}
                            onDrop={(e) => {
                                if (editing || full) return;
                                e.preventDefault();
                                setIsDropping(false);
                                takeFile(e.dataTransfer.files?.[0]);
                            }}
                        >
                            {editing ? (
                                isPolaroid ? (
                                    <div className="add-polaroid" style={{ "--marker": captionColor } as React.CSSProperties}>
                                        <img
                                            className="add-polaroid-saved"
                                            src={savedSrc}
                                            alt={editing.title || "The pinned photo"}
                                            style={{ aspectRatio: String(editing.imageAspect ?? 1) }}
                                        />
                                        <span className="add-polaroid-strip">{title || <em>Your caption</em>}</span>
                                    </div>
                                ) : (
                                    <img className="add-image-saved" src={savedSrc} alt={editing.title || "The pinned picture"} />
                                )
                            ) : src ? (
                                <PolaroidWrap on={isPolaroid} caption={title} marker={captionColor} width={frame.w}>
                                <div
                                    ref={frameRef}
                                    className="add-image-frame"
                                    style={{ width: frame.w, height: frame.h }}
                                    tabIndex={0}
                                    role="group"
                                    aria-label="Drag (or use the arrow keys) to frame the picture"
                                    onPointerDown={onPointerDown}
                                    onPointerMove={onPointerMove}
                                    onPointerUp={onPointerUp}
                                    onPointerCancel={onPointerUp}
                                    onKeyDown={onFrameKey}
                                >
                                    <img
                                        ref={imgRef}
                                        src={src}
                                        alt=""
                                        draggable={false}
                                        onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth || 1, h: e.currentTarget.naturalHeight || 1 })}
                                        style={{
                                            width: natural.w * scale,
                                            height: natural.h * scale,
                                            transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                                        }}
                                    />
                                    <span className="add-image-thirds" aria-hidden="true" />
                                </div>
                                </PolaroidWrap>
                            ) : (
                                <button
                                    type="button"
                                    className="add-image-drop"
                                    onClick={() => inputRef.current?.click()}
                                    disabled={full}
                                    aria-describedby="add-image-picture-label"
                                >
                                    <Icons.Image aria-hidden="true" />
                                    <strong>{full ? "Your board has all its pictures" : "Choose a picture"}</strong>
                                    <small>
                                        {full
                                            ? "Delete one to pin another"
                                            : isSticker
                                              ? "or drop one here · PNG with a see-through background · up to 8 MB"
                                              : "or drop one here · JPG, PNG, WebP, GIF · up to 8 MB"}
                                    </small>
                                </button>
                            )}
                        </div>
                        <input
                            ref={inputRef}
                            type="file"
                            accept={accept.join(",")}
                            hidden
                            onChange={(e) => {
                                takeFile(e.target.files?.[0]);
                                e.target.value = "";
                            }}
                        />
                    </div>

                    {/* SHAPE + ZOOM (once a picture is chosen) */}
                    {!editing && src && (
                        <div className="add-image-tools">
                            {(
                            <div className="add-image-shapes" role="radiogroup" aria-label={isPolaroid ? "Format" : "Shape"}>
                                {(isPolaroid ? POLAROID_SHAPES : SHAPES).map((s) => (
                                    <button
                                        key={s.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={shape === s.id}
                                        className={`add-image-shape add-image-shape--${s.id} ${shape === s.id ? "is-on" : ""}`}
                                        onClick={() => setShape(s.id)}
                                    >
                                        <i aria-hidden="true" />
                                        {s.label}
                                    </button>
                                ))}
                            </div>
                            )}
                            <div className="add-image-zoom">
                                <button type="button" className="btn btn--secondary btn--icon add-image-zoom-btn" onClick={() => setZoom((z) => clamp(z - 0.1, minZoom, ZOOM_MAX))} aria-label="Zoom out" data-tooltip="Zoom out">
                                    <Icons.Minus aria-hidden="true" />
                                </button>
                                <input
                                    type="range"
                                    min={Math.round(minZoom * 100) / 100}
                                    max={ZOOM_MAX}
                                    step={0.01}
                                    value={zoom}
                                    onChange={(e) => setZoom(Number(e.target.value))}
                                    aria-label="Zoom"
                                />
                                <button type="button" className="btn btn--secondary btn--icon add-image-zoom-btn" onClick={() => setZoom((z) => clamp(z + 0.1, minZoom, ZOOM_MAX))} aria-label="Zoom in" data-tooltip="Zoom in">
                                    <Icons.Add aria-hidden="true" />
                                </button>
                                <button type="button" className="btn btn--link add-image-change" onClick={() => inputRef.current?.click()}>
                                    Change picture
                                </button>
                            </div>
                        </div>
                    )}

                    {/* TITLE (optional: it describes the picture) / a polaroid's CAPTION */}
                    <div className="field">
                        <div className="field-label-row add-memo-label-row">
                            <label className="field-label" htmlFor="add-image-name">{isPolaroid ? "Caption" : "Title"}</label>
                            <small className="add-memo-count">{title.length}/{captionMax}</small>
                        </div>
                        <div className="field-control">
                            <input
                                id="add-image-name"
                                className="field-input"
                                value={title}
                                maxLength={captionMax}
                                onChange={(e) => setTitle(capitalizeFirst(e.target.value))}
                                placeholder={
                                    isPolaroid
                                        ? "Written under the photo (optional)"
                                        : isSticker
                                          ? "What's the sticker? (optional)"
                                          : "What's in the picture? (optional)"
                                }
                            />
                        </div>
                    </div>

                    {/* MARKER COLOUR: what a polaroid's caption is written in */}
                    {isPolaroid && (
                        <div className="field">
                            <span className="field-label" id="add-polaroid-marker-label">Marker Color</span>
                            <div className="add-memo-swatches field-box" role="radiogroup" aria-labelledby="add-polaroid-marker-label">
                                {POLAROID_MARKERS.map(({ color, name }) => (
                                    <button
                                        key={color}
                                        type="button"
                                        role="radio"
                                        aria-checked={captionColor === color}
                                        aria-label={`${name} marker`}
                                        data-tooltip={name}
                                        className={`add-polaroid-marker ${captionColor === color ? "is-on" : ""}`}
                                        style={{ "--marker": color } as React.CSSProperties}
                                        onClick={() => setCaptionColor(color)}
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    {/* PIN COLOUR (a sticker sticks: it has no pin) */}
                    {!isSticker && (
                    <div className="field">
                        <span className="field-label" id="add-image-pin-label">Pin Color</span>
                        <div className="add-memo-swatches field-box" role="radiogroup" aria-labelledby="add-image-pin-label">
                            {memoPinColors.map((color) => (
                                <button
                                    key={color}
                                    type="button"
                                    role="radio"
                                    aria-checked={pinColor === color}
                                    aria-label={`Pin ${color}`}
                                    className={`add-memo-pin-swatch ${pinColor === color ? "is-on" : ""}`}
                                    style={{ "--memo-pin": color } as React.CSSProperties}
                                    onClick={() => setPinColor(color)}
                                />
                            ))}
                        </div>
                    </div>
                    )}

                    {errorMsg && (
                        <p className="field-message field-message--danger add-task-error" role="alert">
                            {errorMsg}
                        </p>
                    )}

                    <div className="add-task-actions">
                        <button type="button" className="btn btn--ghost" onClick={handleClose} disabled={loading}>
                            <span>Cancel</span>
                        </button>
                        <button type="submit" className="btn btn--success" disabled={loading || (!editing && (full || !file))}>
                            {editing ? <Icons.Check aria-hidden="true" /> : <Icons.Add aria-hidden="true" />}
                            <span>{editing ? (loading ? "Saving..." : "Save") : loading ? "Pinning..." : `Pin ${noun}`}</span>
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default AddImageModal;
