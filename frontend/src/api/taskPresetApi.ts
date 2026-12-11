// ------------------------------ PRESET TASKS API ------------------------------
// Tasks saved to add again on any day in one click.
import axios from "axios";
import { authHeaders } from "../utils/authHeaders";

const API_URL = "http://localhost:3500/api/task-presets";

export interface TaskPreset {
    _id: string;
    title: string;
    description: string;
    category: string;
    containerColor: string;
}

export const getTaskPresets = async (): Promise<TaskPreset[]> => {
    const res = await axios.get(API_URL, authHeaders());
    return res.data?.presets ?? [];
};

/** Saves a preset; saving the same title again updates it. */
export const saveTaskPreset = async (preset: Omit<TaskPreset, "_id">): Promise<TaskPreset> => {
    const res = await axios.post(API_URL, preset, authHeaders());
    return res.data.preset;
};

export const deleteTaskPreset = async (id: string): Promise<void> => {
    await axios.delete(`${API_URL}/${id}`, authHeaders());
};
