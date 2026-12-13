// ============================================================================
// MemoContext.tsx
// State authority for Memo Board feature
//
// OPTION A ARCHITECTURE:
// - Edit mode = frontend-only mutations
// - Dragging updates memory only
// - Z-index is derived from array order
// - Backend sync happens ONLY on explicit "Done" (future step)
// ============================================================================

import { announce, MEMOS_CHANGED, TASKS_CHANGED, type TaskChangeDetail } from "../utils/linkEvents";
import React, {
    createContext,
    useContext,
    useEffect,
    useRef,
    useState
} from "react";

import { useAuthContext } from "./AuthContext";
import type { BoardEdges } from "../utils/memoUtils/clampPinTransform";

import {
    getAllMemos,
    createMemo,
    createMemoFromTask,
    createImageMemo,
    updateMemo,
    deleteMemo,
    type Memo,
    type MemoTransform,
    type MemoKind
} from "../api/memoApi";

import {
    bringForward,
    sendBackward,
    bringToTop,
} from "../utils/memoUtils/memoZOrder";

// ------------------------------------ TYPES ------------------------------------

type BoardMode = "view" | "edit";

export type MemoModalType =
    | "add"
    | "edit"
    | "view"
    | "deleteConfirm"
    | null;

export interface MemoModalPayload {
    memoId?: string | null;
    /** "add": what to make (memo when missing) */
    kind?: MemoKind;
    memoIds?: string[];
    onConfirmSuccess?: () => void;
}

// ---------------- LAYOUT PAYLOAD ----------------
export interface MemoEdgeHit {
    edges: BoardEdges;
    /** the pin's centre on the board, px */
    pinX: number;
    pinY: number;
    overshootX: number;
    overshootY: number;
}

export interface MemoLayoutPayload {
    id: string;
    xPct: number;
    yPct: number;
    z: number;
    rotation: number;
    scale: number;
    flipX: boolean;
}

interface MemoContextType {
    memos: Memo[];
    loading: boolean;
    boardMode: BoardMode;

    // ---------------- MODAL STATE ----------------
    activeModal: MemoModalType;
    activeModalData: MemoModalPayload | null;

    // ---------------- SELECTION ----------------
    activeMemoId: string | null;
    setActiveMemoId: (id: string | null) => void;

    isMemoAtEdge: boolean;
    setIsMemoAtEdge: (value: boolean) => void;
    /** the dragged memo pushing on the board's edge (draws the red string) */
    edgeHit: MemoEdgeHit | null;
    setEdgeHit: (value: MemoEdgeHit | null) => void;


    // ---------------- ACTIONS ----------------
    loadMemos: () => Promise<void>;
    addMemo: (data: Partial<Memo>) => Promise<void>;
    addMemoFromTask: (taskId: string, pinColor?: string) => Promise<void>;
    /** pin a picture (multipart form, see createImageMemo) */
    addImageMemo: (form: FormData) => Promise<void>;
    updateMemoContent: (id: string, data: Partial<Memo>) => Promise<void>;
    moveMemo: (id: string, xPct: number, yPct: number) => void;
    /** Edit mode's rotate / resize / flip (frontend only; Done saves it) */
    transformMemo: (id: string, patch: MemoTransform) => void;
    bringMemoForward: (id: string) => void;
    sendMemoBackward: (id: string) => void;
    bringMemoToTop: (id: string) => void;
    removeMemo: (id: string) => Promise<void>;

    buildLayoutPayload: () => MemoLayoutPayload[];

    // ---------------- MODAL ACTIONS ----------------
    openModal: (type: MemoModalType, payload?: string | null | MemoModalPayload) => void;
    closeModal: () => void;

    setBoardMode: (mode: BoardMode) => void;
}

// -------------------------------- CONTEXT ------------------------------------

const MemoContext = createContext<MemoContextType | null>(null);

export const useMemoContext = () => {
    const ctx = useContext(MemoContext);
    if (!ctx) {
        throw new Error("useMemoContext must be used within a MemoProvider");
    }
    return ctx;
};

// ====================================================================================
//                                   PROVIDER
// ====================================================================================

export const MemoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { refreshUser, token, user, loading: authLoading } = useAuthContext();

    const [memos, setMemos] = useState<Memo[]>([]);
    // latest memos for event listeners (no stale closure)
    const memosRef = useRef<Memo[]>([]);
    memosRef.current = memos;
    const [loading, setLoading] = useState(false);
    const [boardMode, setBoardMode] = useState<BoardMode>("view");

    // ---------------- MODAL STATE ----------------
    const [activeModal, setActiveModal] = useState<MemoModalType>(null);
    const [activeModalData, setActiveModalData] = useState<MemoModalPayload | null>(null);

    // ---------------- SELECTION ----------------
    const [activeMemoId, setActiveMemoId] = useState<string | null>(null);

    // ---------------- BOUNDARY STATE ----------------
    const [isMemoAtEdge, setIsMemoAtEdge] = useState(false);
    const [edgeHit, setEdgeHit] = useState<MemoEdgeHit | null>(null);

    // -------------------------------------------------------------------------
    // LOAD MEMOS (BACKEND → FRONTEND)
    // -------------------------------------------------------------------------
    const loadMemos = async () => {
        setLoading(true);
        try {
            const data = await getAllMemos();

            /**
             * IMPORTANT:
             * We trust backend ordering on initial load.
             * Z-index will be derived from array order.
             */
            setMemos(data);
        } finally {
            setLoading(false);
        }
    };

    // -------------------------------------------------------------------------
    // CREATE MEMO
    // -------------------------------------------------------------------------
    const addMemo = async (data: Partial<Memo>) => {
        const memo = await createMemo(data);

        /**
         * New memo goes to the TOP visually.
         * Array order = stacking order.
         */
        setMemos(prev => [...prev, memo]);

        await refreshUser();
    };

    const addImageMemo = async (form: FormData) => {
        const memo = await createImageMemo(form);
        setMemos(prev => [...prev, memo]);
        await refreshUser();
    };

    const addMemoFromTask = async (taskId: string, pinColor?: string) => {
        const memo = await createMemoFromTask({ taskId, pinColor });
        setMemos(prev => [...prev, memo]);

        await refreshUser();
    };

    // -------------------------------------------------------------------------
    // UPDATE MEMO CONTENT (NOT POSITION)
    // -------------------------------------------------------------------------
    const updateMemoContent = async (id: string, data: Partial<Memo>) => {
        const updated = await updateMemo(id, data);
        setMemos(prev =>
            prev.map(m => (m._id === id ? updated : m))
        );
        // a memo made from a task shares its note with that task
        if (updated?.taskSourceId) announce(MEMOS_CHANGED);
    };

    // -------------------------------------------------------------------------
    // MOVE MEMO (FRONTEND ONLY)
    // -------------------------------------------------------------------------
    const moveMemo = (id: string, xPct: number, yPct: number) => {
        /**
         * FRONTEND-ONLY POSITION UPDATE
         * No backend calls here.
         */
        setMemos(prev =>
            prev.map(m =>
                m._id === id
                    ? {
                        ...m,
                        position: {
                            ...m.position,
                            xPct,
                            yPct
                        }
                    }
                    : m
            )
        );
    };

    const transformMemo = (id: string, patch: MemoTransform) => {
        setMemos(prev =>
            prev.map(m => (m._id === id ? { ...m, transform: { ...m.transform, ...patch } } : m))
        );
    };

    // -------------------------------------------------------------------------
    // Z-ORDER (FRONTEND ONLY)
    // -------------------------------------------------------------------------

    const bringMemoForward = (id: string) => {
        setMemos(prev => bringForward(prev, id));
    };

    const sendMemoBackward = (id: string) => {
        setMemos(prev => sendBackward(prev, id));
    };

    const bringMemoToTop = (id: string) => {
        setMemos(prev => bringToTop(prev, id));
    };

    // -------------------------------------------------------------------------
    // BUILD FINAL BOARD LAYOUT PAYLOAD
    // -------------------------------------------------------------------------
    const buildLayoutPayload = (): MemoLayoutPayload[] => {
        /**
         * Array order IS z-order.
         * index === z
         */
        return memos.map((memo, index) => ({
            id: memo._id,
            xPct: memo.position.xPct,
            yPct: memo.position.yPct,
            z: index,
            rotation: memo.transform?.rotation ?? 0,
            scale: memo.transform?.scale ?? 1,
            flipX: Boolean(memo.transform?.flipX),
        }));
    };

    // -------------------------------------------------------------------------
    // DELETE MEMO
    // -------------------------------------------------------------------------
    const removeMemo = async (id: string) => {
        await deleteMemo(id);
        setMemos(prev => prev.filter(m => m._id !== id));

        await refreshUser();
    };

    // -------------------------------------------------------------------------
    // MODAL CONTROL
    // -------------------------------------------------------------------------
    const openModal = (type: MemoModalType, payload?: string | null | MemoModalPayload) => {
        setActiveModal(type);

        if (typeof payload === "string" || payload === null || payload === undefined) {
            setActiveMemoId(payload ?? null);
            setActiveModalData(null);
            return;
        }

        setActiveMemoId(payload.memoId ?? null);
        setActiveModalData(payload);
    };

    const closeModal = () => {
        setActiveModal(null);
        setActiveMemoId(null);
        setActiveModalData(null);
    };

    // -------------------------------------------------------------------------
    // INITIAL LOAD
    // -------------------------------------------------------------------------
    // Reload whenever the signed-in account changes (sign in, guest, sign
    // out): loading only once at app start missed accounts signed in later.
    useEffect(() => {
        if (authLoading) return;
        if (!token || !user) {
            setMemos([]);
            return;
        }
        loadMemos();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [authLoading, token, user?._id]);

    // a task's description is its memo's note: reload when tasks change
    useEffect(() => {
        if (!token) return;
        // only when a task's description changed and a memo was made from it
        const reload = (event: Event) => {
            const detail = (event as CustomEvent<TaskChangeDetail | undefined>).detail;
            if (!detail?.noteChanged) return;
            if (!memosRef.current.some((m) => String(m.taskSourceId ?? "") === detail.taskId)) return;
            loadMemos();
        };
        window.addEventListener(TASKS_CHANGED, reload);
        return () => window.removeEventListener(TASKS_CHANGED, reload);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, user?._id]);

    // -------------------------------------------------------------------------
    // PROVIDER VALUE
    // -------------------------------------------------------------------------
    return (
        <MemoContext.Provider
            value={{
                memos,
                loading,
                boardMode,

                activeModal,
                activeModalData,

                activeMemoId,
                setActiveMemoId,

                isMemoAtEdge,
                setIsMemoAtEdge,
                edgeHit,
                setEdgeHit,


                loadMemos,
                addMemo,
                addMemoFromTask,
                addImageMemo,
                updateMemoContent,
                moveMemo,
                transformMemo,
                bringMemoForward,
                sendMemoBackward,
                bringMemoToTop,
                removeMemo,

                buildLayoutPayload,

                openModal,
                closeModal,

                setBoardMode
            }}
        >
            {children}
        </MemoContext.Provider>
    );
};
