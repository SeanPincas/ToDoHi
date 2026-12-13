// ============================================================================
// useOutlinedSticker: the sticker on its even white border (utils/stickerOutline).
// Returns null while it's being worked out, or if it couldn't be; show the
// plain picture then (CSS gives it a simple edge, class "is-outline-pending").
// ============================================================================
import { useEffect, useState } from "react";
import { outlinedStickerUrl } from "../utils/stickerOutline";

export const useOutlinedSticker = (src: string | undefined, isSticker: boolean): string | null => {
    const [outlined, setOutlined] = useState<string | null>(null);

    useEffect(() => {
        setOutlined(null);
        if (!isSticker || !src) return;
        let alive = true;
        outlinedStickerUrl(src)
            .then((url) => alive && setOutlined(url))
            .catch(() => undefined); // logged once in outlinedStickerUrl
        return () => {
            alive = false;
        };
    }, [src, isSticker]);

    return outlined;
};
