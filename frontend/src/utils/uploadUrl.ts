// ============================================================================
// uploadUrl.ts: where the backend lives, and full URLs for what it serves.
//
// The address comes from VITE_API_URL (frontend/.env, or the host's settings
// when deployed), e.g. VITE_API_URL=https://todohi-api.onrender.com
// Without it, the local backend is used.
// ============================================================================
export const BACKEND_ORIGIN = (import.meta.env.VITE_API_URL || "http://localhost:3500").replace(/\/+$/, "");

/** the backend's API root, e.g. `${API_BASE}/tasks` */
export const API_BASE = `${BACKEND_ORIGIN}/api`;

export const resolveUploadUrl = (path?: string | null) => {
    if (!path) return "";
    if (/^(https?:|blob:|data:)/.test(path)) return path;
    return `${BACKEND_ORIGIN}${path}`;
};

/** a user's profile picture, or the default one */
export const profilePictureSrc = (profilePicture?: string | null) =>
    profilePicture ? resolveUploadUrl(profilePicture) : "/default-profile.webp";
