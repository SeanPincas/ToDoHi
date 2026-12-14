// ============================================================================
// TodoKun.tsx: Todo-kun, the AI helper's mascot. A simple line-drawn face of a
// boy with round glasses (original drawing, inline SVG: sharp at any size,
// no image file). Decorative: always aria-hidden; the label lives on the button
// or heading next to him.
//
// Expressions follow the chat (AssistantWidget):
//   happy    - idle, after an answer
//   thinking - while a reply is on its way (eyes up, thought dots)
//   talking  - while a new reply appears (mouth moves)
//   sad      - an error or a daily limit
// ============================================================================
import React from "react";

export type TodoKunMood = "happy" | "talking" | "thinking" | "sad";

interface Props {
    size?: number;
    mood?: TodoKunMood;
    className?: string;
}

const INK = "#2b2a33";
const SKIN = "#f5d9bf";
const LINE = "#4a3426";
const FRAME = "#1e4276";

const Blush: React.FC<{ opacity: number }> = ({ opacity }) => (
    <>
        <ellipse cx="20.5" cy="48.5" rx="3" ry="1.6" fill="#f2a1a1" opacity={opacity} />
        <ellipse cx="43.5" cy="48.5" rx="3" ry="1.6" fill="#f2a1a1" opacity={opacity} />
    </>
);

/** eyes, mouth and extras for each expression (drawn under the glasses) */
const Expression: React.FC<{ mood: TodoKunMood }> = ({ mood }) => {
    switch (mood) {
        case "talking":
            return (
                <>
                    <ellipse cx="25" cy="41.2" rx="1.6" ry="2" fill={INK} />
                    <ellipse cx="39" cy="41.2" rx="1.6" ry="2" fill={INK} />
                    <Blush opacity={0.5} />
                    <g className="todo-kun-mouth">
                        <path d="M29.4 49.4 Q32 49 34.6 49.4 Q34 53.2 32 53.2 Q30 53.2 29.4 49.4 Z" fill="#8a3d36" stroke={LINE} strokeWidth="1.2" strokeLinejoin="round" />
                        <path d="M30.6 51.9 Q32 51.2 33.4 51.9" fill="none" stroke="#e98c8c" strokeWidth="1.1" strokeLinecap="round" />
                    </g>
                </>
            );
        case "thinking":
            return (
                <>
                    <ellipse cx="26.3" cy="39.6" rx="1.5" ry="1.9" fill={INK} />
                    <ellipse cx="40.3" cy="39.6" rx="1.5" ry="1.9" fill={INK} />
                    <Blush opacity={0.35} />
                    <path d="M29.6 50.6 L34.6 49.6" fill="none" stroke={LINE} strokeWidth="1.5" strokeLinecap="round" />
                    <g className="todo-kun-dots" fill="#6f6a60">
                        <circle cx="55" cy="16" r="1.6" />
                        <circle cx="58.5" cy="11" r="2.1" />
                        <circle cx="61" cy="5" r="2.6" />
                    </g>
                </>
            );
        case "sad":
            return (
                <>
                    <path d="M22.4 40.6 Q25 42.8 27.6 40.6" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
                    <path d="M36.4 40.6 Q39 42.8 41.6 40.6" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
                    <Blush opacity={0.3} />
                    <path className="todo-kun-tear" d="M21.2 45.5 Q20.2 47.4 21.2 48.2 Q22.2 47.4 21.2 45.5 Z" fill="#7fb4e6" />
                    <path d="M29.5 52 Q32 49.6 34.5 52" fill="none" stroke={LINE} strokeWidth="1.5" strokeLinecap="round" />
                </>
            );
        case "happy":
        default:
            return (
                <>
                    <path d="M22.4 42 Q25 39.6 27.6 42" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
                    <path d="M36.4 42 Q39 39.6 41.6 42" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
                    <Blush opacity={0.6} />
                    <path d="M29.5 50 Q32 52.4 34.5 50" fill="none" stroke={LINE} strokeWidth="1.5" strokeLinecap="round" />
                </>
            );
    }
};

const TodoKun: React.FC<Props> = ({ size = 32, mood = "happy", className = "" }) => (
    <svg
        className={`todo-kun todo-kun--${mood} ${className}`}
        width={size}
        height={size}
        viewBox="0 0 64 64"
        aria-hidden="true"
        focusable="false"
    >
        {/* hair (back), ears, face */}
        <path d="M12 34 C10 16 22 7 33 7 C45 7 55 15 53 34 L50 30 L14 30 Z" fill={INK} />
        <ellipse cx="13.5" cy="38" rx="3.2" ry="4.2" fill={SKIN} stroke={LINE} strokeWidth="1.3" />
        <ellipse cx="50.5" cy="38" rx="3.2" ry="4.2" fill={SKIN} stroke={LINE} strokeWidth="1.3" />
        <path d="M15 30 C15 46 22 56 32 56 C42 56 49 46 49 30 Z" fill={SKIN} stroke={LINE} strokeWidth="1.4" strokeLinejoin="round" />
        {/* fringe */}
        <path
            d="M12 34 C12 18 22 10 33 10 C45 10 53 18 52 34 L48.5 30 L45.5 34.5 L41.5 29.5 L37.5 34 L33 29 L28.5 34 L24.5 29.5 L20.5 34.5 L16.5 30 Z"
            fill={INK}
            stroke={INK}
            strokeWidth="1"
            strokeLinejoin="round"
        />
        <path d="M24 15 C28 13 33 13 37 14" fill="none" stroke="#5b5a68" strokeWidth="1.6" strokeLinecap="round" />

        <Expression mood={mood} />

        {/* round glasses (clear lenses, so the eyes stay crisp) */}
        <circle cx="25" cy="41" r="6.3" fill="none" stroke={FRAME} strokeWidth="2" />
        <circle cx="39" cy="41" r="6.3" fill="none" stroke={FRAME} strokeWidth="2" />
        <path d="M31.3 40.5 Q32 39.4 32.7 40.5" fill="none" stroke={FRAME} strokeWidth="1.8" strokeLinecap="round" />
        <path d="M18.7 40 L15.5 38.8 M45.3 40 L48.5 38.8" stroke={FRAME} strokeWidth="1.6" strokeLinecap="round" />
        <path d="M27.6 37.2 L29 38.4 M41.6 37.2 L43 38.4" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" />
    </svg>
);

export default TodoKun;
