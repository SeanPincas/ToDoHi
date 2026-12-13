// ============================================================================
// clampPinTransform.ts
// Clamps live drag movement so the PIN never leaves the cork board
// FRONTEND-ONLY (DnD-kit transform clamp)
// ============================================================================

export interface ClampedTransform {
    transform: {
        x: number;
        y: number;
        scaleX: number;
        scaleY: number;
    };
    isClamped: boolean;
    /** which board edges are holding the pin back */
    edges: BoardEdges;
    /** how far past the edge the pointer is pushing (px, ≥ 0) */
    overshoot: { x: number; y: number };
}

export interface BoardEdges {
    left: boolean;
    right: boolean;
    top: boolean;
    bottom: boolean;
}

interface ClampPinTransformArgs {
    transformX: number;
    transformY: number;
    pinX: number;
    pinY: number;
    boardWidth: number;
    boardHeight: number;
    boundaryPadding: number;
}

export function clampPinTransform({
    transformX,
    transformY,
    pinX,
    pinY,
    boardWidth,
    boardHeight,
    boundaryPadding,
}: ClampPinTransformArgs): ClampedTransform {
    // --------------------------------------------------
    // Compute proposed pin position after movement
    // --------------------------------------------------
    const nextPinX = pinX + transformX;
    const nextPinY = pinY + transformY;

    // --------------------------------------------------
    // Clamp pin inside board bounds
    // --------------------------------------------------
    let clampedX = transformX;
    let clampedY = transformY;

    if (nextPinX < boundaryPadding) {
        clampedX = boundaryPadding - pinX;
    }

    if (nextPinX > boardWidth - boundaryPadding) {
        clampedX = boardWidth - boundaryPadding - pinX;
    }

    if (nextPinY < boundaryPadding) {
        clampedY = boundaryPadding - pinY;
    }

    if (nextPinY > boardHeight - boundaryPadding) {
        clampedY = boardHeight - boundaryPadding - pinY;
    }

    const isClamped =
        clampedX !== transformX ||
        clampedY !== transformY;

    const edges: BoardEdges = {
        left: nextPinX < boundaryPadding,
        right: nextPinX > boardWidth - boundaryPadding,
        top: nextPinY < boundaryPadding,
        bottom: nextPinY > boardHeight - boundaryPadding,
    };

    return {
        transform: {
            x: clampedX,
            y: clampedY,
            scaleX: 1,
            scaleY: 1,
        },

        isClamped,
        edges,
        overshoot: {
            x: Math.abs(transformX - clampedX),
            y: Math.abs(transformY - clampedY),
        },
    };
}
