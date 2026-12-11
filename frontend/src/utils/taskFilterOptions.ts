// ============================================================================
// taskFilterOptions.ts
// Options for the shared Filter modal (TodoFilterModal): categories A-Z with
// "Others" last, and every task colour as a pen. Used by the Review Last
// Active Day and Task Archive pages (the To-Do card builds its own).
// ============================================================================
import {
    CATEGORY_LABELS,
    TASK_CATEGORIES,
    TASK_CATEGORY_ICON_MAP,
    TASK_COLORS,
    resolveTaskContainerColorToHex,
} from "./taskUtils";
import type { FilterOption } from "../components/dashboard/TodoFilterModal";

export const CATEGORY_FILTER_OPTIONS: FilterOption[] = [
    { value: "all", label: "All", iconKey: "List" },
    ...[...TASK_CATEGORIES]
        .sort((a, b) => (a === "others" ? 1 : b === "others" ? -1 : CATEGORY_LABELS[a].localeCompare(CATEGORY_LABELS[b])))
        .map((cat) => ({ value: cat, label: CATEGORY_LABELS[cat], iconKey: TASK_CATEGORY_ICON_MAP[cat] })),
];

export const COLOR_FILTER_OPTIONS: FilterOption[] = [
    { value: "all", label: "All colours" },
    ...Object.entries(TASK_COLORS).flatMap(([name, shades]) => [
        { value: `${name}-light`, label: `${name} light`, swatch: shades.light },
        { value: `${name}-normal`, label: `${name} normal`, swatch: shades.normal },
        { value: `${name}-dark`, label: `${name} dark`, swatch: shades.dark },
    ]),
];

/** Does a task (or archive entry) match a category + colour filter? */
export const matchesTaskFilter = (
    item: { category?: string; containerColor?: string },
    filter: { category: string; color: string }
) =>
    (filter.category === "all" || item.category === filter.category) &&
    (filter.color === "all" ||
        resolveTaskContainerColorToHex(item.containerColor) === resolveTaskContainerColorToHex(filter.color));
