// ============================================================================
// ToastStack.tsx: the deck of toast flash cards (see context/ToastContext).
// Top right on a desk, bottom centre on a phone. The newest card lies on
// top; up to three older ones peek out behind it as blank cards.
// ============================================================================
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { Icons } from "../../../styles/iconLibrary";
import type { ToastItem, ToastKind } from "../../../context/ToastContext";

import "./ToastStack.css";

const KIND_ICON: Record<ToastKind, keyof typeof Icons> = {
    success: "Check",
    error: "Warning",
    info: "Info",
    undo: "Undo",
};

const ACTION_BUTTON: Record<ToastKind, string> = {
    success: "btn--success",
    error: "btn--danger",
    info: "btn--primary",
    undo: "btn--secondary",
};

interface CardProps {
    toast: ToastItem;
    onTop: boolean;
    depth: number;
    onDismiss: (id: number) => void;
}

const ToastCard: React.FC<CardProps> = ({ toast, onTop, depth, onDismiss }) => {
    const [paused, setPaused] = useState(false);
    const [busy, setBusy] = useState(false);
    const remaining = useRef(toast.duration);
    const Icon = Icons[KIND_ICON[toast.kind]];

    // only the top card counts down; hover or keyboard focus holds it
    useEffect(() => {
        if (!onTop || paused || busy || toast.duration <= 0) return;
        const started = Date.now();
        const timer = window.setTimeout(() => onDismiss(toast.id), remaining.current);
        return () => {
            window.clearTimeout(timer);
            remaining.current = Math.max(800, remaining.current - (Date.now() - started));
        };
    }, [onTop, paused, busy, toast.id, toast.duration, onDismiss]);

    const runAction = async () => {
        if (!toast.action || busy) return;
        setBusy(true);
        try {
            await toast.action.onClick();
            onDismiss(toast.id);
        } catch (err) {
            // the action reports its own failure (usually with a new toast)
            console.error("[ToastStack] Toast action failed:", err);
            setBusy(false);
        }
    };

    return (
        <div
            className={`toast-card toast-card--${toast.kind} ${onTop ? "is-top" : "is-behind"}`}
            style={{ "--toast-depth": depth } as React.CSSProperties}
            role={toast.kind === "error" ? "alert" : "status"}
            aria-hidden={onTop ? undefined : true}
            inert={!onTop}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
            onFocus={() => setPaused(true)}
            onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false);
            }}
        >
            <header className="toast-card-head">
                <Icon className="toast-card-icon" aria-hidden="true" />
                <strong className="toast-card-title">{toast.title}</strong>
                <button
                    type="button"
                    className="btn btn--secondary btn--icon toast-card-close"
                    aria-label="Dismiss"
                    onClick={() => onDismiss(toast.id)}
                >
                    <Icons.Close aria-hidden="true" />
                </button>
            </header>
            {toast.message && <p className="toast-card-message">{toast.message}</p>}
            {toast.action && (
                <div className="toast-card-foot">
                    <button type="button" className={`btn ${ACTION_BUTTON[toast.kind]}`} onClick={runAction} disabled={busy}>
                        {busy ? "Working…" : toast.action.label}
                    </button>
                </div>
            )}
        </div>
    );
};

const ToastStack: React.FC<{ toasts: ToastItem[]; onDismiss: (id: number) => void }> = ({ toasts, onDismiss }) =>
    createPortal(
        <section className="toast-stack" aria-label="Notifications">
            {toasts.map((toast, i) => (
                <ToastCard key={toast.id} toast={toast} onTop={i === 0} depth={i} onDismiss={onDismiss} />
            ))}
        </section>,
        document.body,
    );

export default ToastStack;
