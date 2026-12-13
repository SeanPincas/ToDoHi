// ------------------------------ MEMO API (CONNECTS FRONTEND ↔ BACKEND) ------------------------------
import axios from "axios";
import { authHeaders } from "../utils/authHeaders";
import { API_BASE } from "../utils/uploadUrl";

const API_URL = `${API_BASE}/memoboard`;

// ------------------------------ TYPES ------------------------------
export interface MemoPosition {
    xPct: number;
    yPct: number;
    z: number;
}

/** how an item hangs on the board (set in Edit mode) */
export interface MemoTransform {
    rotation?: number; // degrees, around the pin
    scale?: number; // 1 = the board's normal card size
    flipX?: boolean; // mirrored (pictures only)
}

export type MemoKind = "memo" | "list" | "image" | "polaroid" | "sticker";

/** a row of a list */
export interface MemoListItem {
    text: string;
    done?: boolean;
}

export interface Memo {
    _id: string;
    userId: string;
    title: string;
    content: string;
    category: string;
    containerColor: string;
    pinColor: string;
    position: MemoPosition;
    createdAt: string;
    updatedAt: string;
    taskSourceId?: string | null;
    kind?: MemoKind; // memo when missing (the other kinds come in later phases)
    listItems?: MemoListItem[]; // kind "list"
    imageUrl?: string; // a picture's served path (/api/files/<id>; older ones /uploads/...)
    imageAspect?: number; // a picture's width ÷ height
    captionColor?: string; // a polaroid's marker colour
    transform?: MemoTransform;
}

// ------------------------------ API CALLS ------------------------------
export const getAllMemos = async (): Promise<Memo[]> => {
    const res = await axios.get(API_URL, authHeaders())

    return res.data;
};

// CREATE MEMO
export const createMemo = async (data: {
    kind?: MemoKind;
    listItems?: MemoListItem[];
    title?: string;
    content?: string;
    category?: string;
    containerColor?: string;
    pinColor?: string;
    position?: {
        xPct: number;
        yPct: number;
    };
}): Promise<Memo> => {
    const res = await axios.post(API_URL, data, authHeaders());

    return res.data.memo;
};

// CREATE EMO FROM TASK
/** pin a picture: multipart (image + title, category, pinColor, aspect, kind) */
export const createImageMemo = async (form: FormData): Promise<Memo> => {
    // multipart, not the JSON default (axios adds the boundary)
    const { headers } = authHeaders();
    const res = await axios.post(`${API_URL}/image`, form, {
        headers: { Authorization: headers.Authorization, "Content-Type": "multipart/form-data" },
    });
    return res.data.memo;
};

export const createMemoFromTask = async (data: {
    taskId: string;
    pinColor?: string;
}): Promise<Memo> => {
    const res = await axios.post(`${API_URL}/from-task`, data, authHeaders());

    return res.data.memo;
};

// UPDATE MEMO CONTENT
export const updateMemo = async (
    memoId: string,
    updates: {
        listItems?: MemoListItem[];
        captionColor?: string;
        title?: string;
        content?: string;
        category?: string;
        containerColor?: string;
        pinColor?: string;
    }
): Promise<Memo> => {
    const res = await axios.put(`${API_URL}/${memoId}`, updates, authHeaders());

    return res.data.memo;
};

// UPDATE MEMO BOARD LAYOUT (BATCH) -------
export const updateMemoLayout = async (
    layout: {
        id: string;
        xPct: number;
        yPct: number;
        z: number;
        rotation?: number;
        scale?: number;
        flipX?: boolean;
    }[]
): Promise<void> => {
    await axios.patch(
        `${API_URL}/layout`,
        { layout },
        authHeaders()
    );
};

// DELETE MEMO
export const deleteMemo = async (memoId: string): Promise<void> => {
    await axios.delete(`${API_URL}/${memoId}`, authHeaders());
};
