// ============================================================================
// stickerOutline.ts: a die-cut sticker's white border, baked into the picture.
//
// The border is measured, not faked: every pixel gets its true (Euclidean)
// distance to the picture's opaque edge, and everything within `radius` of it
// turns white. So the border is the same thickness all the way round, on
// curves, sharp corners and thin parts alike, with a soft anti-aliased edge.
// (CSS drop-shadow copies can only push the edge in a few directions, which
// leaves the border thinner on the diagonals.)
//
// Distance transform: Felzenszwalb & Huttenlocher, two 1-D passes, O(pixels).
// ============================================================================

const FAR = 1e20;

/** squared distance to the nearest 0 in f (1-D, in place into d) */
const edt1d = (f: Float64Array, n: number, d: Float64Array, v: Int32Array, z: Float64Array) => {
    let k = 0;
    v[0] = 0;
    z[0] = -FAR;
    z[1] = FAR;
    for (let q = 1; q < n; q++) {
        let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) {
            k--;
            s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        }
        k++;
        v[k] = q;
        z[k] = s;
        z[k + 1] = FAR;
    }
    k = 0;
    for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
    }
};

/**
 * The border's alpha (0–255) for an image's alpha channel: full inside the
 * picture and out to `radius` px from its edge, fading over the last pixel.
 */
export const outlineAlpha = (alpha: Uint8ClampedArray, w: number, h: number, radius: number): Uint8ClampedArray => {
    const grid = new Float64Array(w * h);
    for (let i = 0; i < w * h; i++) grid[i] = alpha[i] >= 128 ? 0 : FAR;

    const n = Math.max(w, h);
    const f = new Float64Array(n);
    const d = new Float64Array(n);
    const v = new Int32Array(n);
    const z = new Float64Array(n + 1);

    // columns, then rows
    for (let x = 0; x < w; x++) {
        for (let y = 0; y < h; y++) f[y] = grid[y * w + x];
        edt1d(f, h, d, v, z);
        for (let y = 0; y < h; y++) grid[y * w + x] = d[y];
    }
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) f[x] = grid[y * w + x];
        edt1d(f, w, d, v, z);
        for (let x = 0; x < w; x++) grid[y * w + x] = d[x];
    }

    const out = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) {
        const a = radius + 0.5 - Math.sqrt(grid[i]);
        out[i] = a >= 1 ? 255 : a <= 0 ? 0 : Math.round(a * 255);
    }
    return out;
};

/** border thickness for a sticker of this size: 2.5% of its long side */
export const stickerOutlineRadius = (width: number, height: number) => Math.max(4, Math.round(Math.max(width, height) * 0.025));

/**
 * A new canvas: the sticker on its white border. It's `radius` (+1) px bigger
 * on every side, so the border is never cut off at the picture's edges.
 */
export const withStickerOutline = (source: HTMLCanvasElement, radius: number): HTMLCanvasElement => {
    const pad = Math.ceil(radius) + 1;
    const w = source.width + pad * 2;
    const h = source.height + pad * 2;

    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return source;

    // the picture's alpha, padded
    ctx.drawImage(source, pad, pad);
    const picture = ctx.getImageData(0, 0, w, h);
    const alpha = new Uint8ClampedArray(w * h);
    for (let i = 0; i < w * h; i++) alpha[i] = picture.data[i * 4 + 3];

    // the white border underneath…
    const border = outlineAlpha(alpha, w, h, radius);
    const white = ctx.createImageData(w, h);
    for (let i = 0; i < w * h; i++) {
        white.data[i * 4] = 255;
        white.data[i * 4 + 1] = 255;
        white.data[i * 4 + 2] = 255;
        white.data[i * 4 + 3] = border[i];
    }
    ctx.putImageData(white, 0, 0);

    // …and the picture back on top
    ctx.drawImage(source, pad, pad);
    return canvas;
};

// ---------------------------------------------------------------------------
// Drawing stickers: every sticker is shown with its border, worked out once
// per picture in the browser and kept for the visit. (Worked out on display,
// not when pinning, so stickers pinned earlier get it too.)
// ---------------------------------------------------------------------------

/** pictures are outlined at this size at most: plenty for the board and the big view */
const OUTLINE_WORK_SIZE = 800;

const outlinedCache = new Map<string, Promise<string>>();

const buildOutlined = async (src: string): Promise<string> => {
    // fetched with CORS, so the canvas may read the pixels (the backend allows our origin)
    const res = await fetch(src, { mode: "cors" });
    if (!res.ok) throw new Error(`Sticker ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob());
    const scale = Math.min(1, OUTLINE_WORK_SIZE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No canvas");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const outlined = withStickerOutline(canvas, stickerOutlineRadius(canvas.width, canvas.height));
    const blob = await new Promise<Blob | null>((resolve) => outlined.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("No blob");
    return URL.createObjectURL(blob);
};

/** a sticker picture's URL → the URL of it on its white border (cached) */
export const outlinedStickerUrl = (src: string): Promise<string> => {
    let pending = outlinedCache.get(src);
    if (!pending) {
        pending = buildOutlined(src);
        outlinedCache.set(src, pending);
        pending.catch((err) => {
            outlinedCache.delete(src); // try again next time
            console.warn("[stickerOutline] Couldn't outline a sticker, showing it with the simple edge:", err);
        });
    }
    return pending;
};
