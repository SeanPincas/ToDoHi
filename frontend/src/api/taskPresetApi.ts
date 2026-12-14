// ------------------------------ PRESET TASKS API ------------------------------
// Tasks saved to add again on any day in one click.
import axios from "axios";
import { authHeaders } from "../utils/authHeaders";
import { API_BASE } from "../utils/uploadUrl";

const API_URL = `${API_BASE}/task-presets`;

export interface TaskPreset {
    _id: string;
    title: string;
    description: string;
    category: string;
    containerColor: string;
}

/** The user's preset tasks, in the order they were saved. */
export const getTaskPresets = async (): Promise<TaskPreset[]> => {
    const res = await axios.get(API_URL, authHeaders());
    return res.data.presets ?? [];
};

/** Removes a preset (tasks already added from it stay). */
export const deleteTaskPreset = async (id: string): Promise<void> => {
    await axios.delete(`${API_URL}/${id}`, authHeaders());
};

/** Saves a preset; saving the same title again updates it. */
export const saveTaskPreset = async (preset: Omit<TaskPreset, "_id">): Promise<TaskPreset> => {
    const res = await axios.post(API_URL, preset, authHeaders());
    return res.data.preset;
};
