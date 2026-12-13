// ============================================================================
// ToastContext.tsx: small flash cards that pop up at the corner of the desk
// to say something happened ("Memo pinned", "Couldn't save the layout").
//
//   const toast = useToast();
//   toast.success("Memo pinned", "“Books to read” is on the board.");
//   toast.error("Couldn't save the layout", "Try again.", { label: "Try again", onClick: retry });
//
// Kinds: success · error · info · undo (each its own border colour and icon).
// Several at once stack like a deck; only the top card counts down, so every
// message gets its full time on top. The stack is drawn by <ToastStack />.
// ============================================================================
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";

import ToastStack from "../components/common/toast/ToastStack";

export type ToastKind = "success" | "error" | "info" | "undo";

export interface ToastAction {
    label: string;
    onClick: () => void | Promise<void>;
}

export interface ToastInput {
    kind?: ToastKind;
    title: string;
    message?: string;
    action?: ToastAction;
    /** ms on top of the stack before it leaves by itself (0 = stays until dismissed) */
    duration?: number;
}

export interface ToastItem extends Required<Pick<ToastInput, "kind" | "title" | "duration">> {
    id: number;
    message?: string;
    action?: ToastAction;
}

interface ToastApi {
    show: (toast: ToastInput) => number;
    dismiss: (id: number) => void;
    success: (title: string, message?: string, action?: ToastAction) => number;
    error: (title: string, message?: string, action?: ToastAction) => number;
    info: (title: string, message?: string, action?: ToastAction) => number;
    undo: (title: string, action: ToastAction, message?: string) => number;
}

/** how long each kind stays on top (an action adds time to reach it) */
const DURATION: Record<ToastKind, number> = {
    success: 3500,
    info: 5000,
    undo: 6000,
    error: 7000,
};
const ACTION_EXTRA = 2000;
/** cards kept in the deck; older ones fall off the bottom */
const MAX_TOASTS = 4;

const ToastContext = createContext<ToastApi | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [toasts, setToasts] = useState<ToastItem[]>([]);
    const nextId = useRef(1);

    const dismiss = useCallback((id: number) => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
    }, []);

    const show = useCallback((input: ToastInput) => {
        const id = nextId.current++;
        const kind = input.kind ?? "info";
        const duration = input.duration ?? DURATION[kind] + (input.action ? ACTION_EXTRA : 0);
        const item: ToastItem = { id, kind, title: input.title, message: input.message, action: input.action, duration };
        // newest first; the deck keeps MAX_TOASTS
        setToasts((prev) => [item, ...prev].slice(0, MAX_TOASTS));
        return id;
    }, []);

    const api = useMemo<ToastApi>(
        () => ({
            show,
            dismiss,
            success: (title, message, action) => show({ kind: "success", title, message, action }),
            error: (title, message, action) => show({ kind: "error", title, message, action }),
            info: (title, message, action) => show({ kind: "info", title, message, action }),
            undo: (title, action, message) => show({ kind: "undo", title, message, action }),
        }),
        [show, dismiss],
    );

    return (
        <ToastContext.Provider value={api}>
            {children}
            <ToastStack toasts={toasts} onDismiss={dismiss} />
        </ToastContext.Provider>
    );
};

export const useToast = (): ToastApi => {
    const ctx = useContext(ToastContext);
    if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
    return ctx;
};
