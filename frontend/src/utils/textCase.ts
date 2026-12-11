// ============================================================================
// textCase.ts
// Field rule (context/ui-paper-spacing-rules.md, "Text fields"): the first
// letter typed in a title or description is always a capital.
// ============================================================================

/** "hello" → "Hello". Only the first character changes; the rest is kept. */
export const capitalizeFirst = (value: string): string =>
    value ? value.charAt(0).toLocaleUpperCase() + value.slice(1) : value;
