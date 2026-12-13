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

/** Saves a preset; saving the same title again updates it. */
export const saveTaskPreset = async (preset: Omit<TaskPreset, "_id">): Promise<TaskPreset> => {
    const res = await axios.post(API_URL, preset, authHeaders());
    return res.data.preset;
};
