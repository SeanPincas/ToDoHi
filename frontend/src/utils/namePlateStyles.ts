// ============================================================================
// namePlateStyles.ts: how the Memo Board's name is lettered (a user
// preference, preference.namePlateStyle). Drawn by components/memo/NamePlate.
// ============================================================================
export const NAME_PLATE_STYLES = [
    { id: "plate-brass", name: "Engraved brass" },
    { id: "plate-marker", name: "Marker on paper" },
    { id: "plate-ransom", name: "Magazine cut-outs" },
    { id: "plate-typewriter", name: "Typewriter label" },
    { id: "plate-labelmaker", name: "Label-maker tape" },
    { id: "plate-chalk", name: "Chalk slate" },
    { id: "plate-pyro", name: "Wood-burned" },
    { id: "plate-vinyl", name: "Letter stickers" },
    { id: "plate-patch", name: "Embroidered patch" },
    { id: "plate-tiles", name: "Letter tiles" },
] as const;

export type NamePlateStyleId = (typeof NAME_PLATE_STYLES)[number]["id"];

export const DEFAULT_NAME_PLATE_STYLE: NamePlateStyleId = "plate-brass";

export const normalizeNamePlateStyle = (style?: string | null): NamePlateStyleId =>
    (NAME_PLATE_STYLES.find((s) => s.id === style)?.id ?? DEFAULT_NAME_PLATE_STYLE) as NamePlateStyleId;
