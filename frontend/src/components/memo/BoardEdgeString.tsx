// ============================================================================
// BoardEdgeString.tsx: the "edge of the board" alert, detective-board style.
// When a dragged memo pushes against an edge, a strand of red yarn appears
// along that edge, stretched between two red pins at its corners. The memo's
// pin presses into it, so it bends toward the frame (the harder you push,
// the further it gives), and it twangs as it first takes the strain.
// ============================================================================
import React from "react";
import type { MemoEdgeHit } from "../../context/MemoContext";
import "./BoardEdgeString.css";

interface Props {
    hit: MemoEdgeHit | null;
    width: number;
    height: number;
}

type Side = "left" | "right" | "top" | "bottom";

const INSET = 6; // the string's distance from the board's edge
const PIN_R = 9; // the memo pin's radius: the string rests just outside it
const MAX_GIVE = 14; // the most the string bends

const BoardEdgeString: React.FC<Props> = ({ hit, width, height }) => {
    if (!hit || width <= 0 || height <= 0) return null;

    const sides = (["left", "right", "top", "bottom"] as Side[]).filter((side) => hit.edges[side]);
    if (!sides.length) return null;

    const strands = sides.map((side) => {
        const horizontal = side === "top" || side === "bottom";
        const give = Math.min(MAX_GIVE, 3 + (horizontal ? hit.overshootY : hit.overshootX) * 0.35);

        // the strand's two corner pins and the point where the memo's pin presses
        let a: [number, number];
        let b: [number, number];
        let press: [number, number];
        if (side === "left") {
            a = [INSET, INSET];
            b = [INSET, height - INSET];
            press = [Math.max(1, Math.min(INSET, hit.pinX - PIN_R) - give), hit.pinY];
        } else if (side === "right") {
            a = [width - INSET, INSET];
            b = [width - INSET, height - INSET];
            press = [Math.min(width - 1, Math.max(width - INSET, hit.pinX + PIN_R) + give), hit.pinY];
        } else if (side === "top") {
            a = [INSET, INSET];
            b = [width - INSET, INSET];
            press = [hit.pinX, Math.max(1, Math.min(INSET, hit.pinY - PIN_R) - give)];
        } else {
            a = [INSET, height - INSET];
            b = [width - INSET, height - INSET];
            press = [hit.pinX, Math.min(height - 1, Math.max(height - INSET, hit.pinY + PIN_R) + give)];
        }

        const d = `M${a[0]} ${a[1]} L${press[0]} ${press[1]} L${b[0]} ${b[1]}`;
        return { side, d, a, b };
    });

    return (
        <svg className="board-edge-string" width={width} height={height} aria-hidden="true">
            <defs>
                <radialGradient id="edge-pin-red" cx="35%" cy="30%" r="70%">
                    <stop offset="0" stopColor="#fff" />
                    <stop offset="0.18" stopColor="#ff6b5e" />
                    <stop offset="0.45" stopColor="#c0392b" />
                    <stop offset="1" stopColor="#6e1810" />
                </radialGradient>
                <filter id="edge-string-shadow" x="-5%" y="-5%" width="110%" height="110%">
                    <feDropShadow dx="1.5" dy="2" stdDeviation="1.2" floodColor="#2a0a05" floodOpacity="0.45" />
                </filter>
            </defs>

            {strands.map(({ side, d, a, b }) => (
                // key on the side: a new edge twangs once; pushing harder just bends it
                <g key={side} className={`board-edge-strand board-edge-strand--${side}`}>
                    <g filter="url(#edge-string-shadow)">
                        <path className="board-edge-yarn" d={d} />
                        <path className="board-edge-yarn-twist" d={d} />
                    </g>
                    {[a, b].map(([x, y], i) => (
                        <g key={i} className="board-edge-pin">
                            <circle cx={x + 2} cy={y + 3} r={6} fill="rgba(0,0,0,0.3)" />
                            <circle cx={x} cy={y} r={6} fill="url(#edge-pin-red)" />
                        </g>
                    ))}
                </g>
            ))}
        </svg>
    );
};

export default BoardEdgeString;
