const MEMO_TITLE_MAX_LENGTH = 65;
const MEMO_CONTENT_MAX_LENGTH = 650;
// a list: up to 15 rows of up to 80 characters
const LIST_MAX_ITEMS = 15;
const LIST_ITEM_MAX_LENGTH = 80;
const MEMO_KINDS = ["memo", "list", "image", "polaroid", "sticker"];
// the kinds that can be made today (the others come in later phases)
const CREATABLE_KINDS = ["memo", "list"];

function normalizeMemoTitle(value) {
    return typeof value === "string" ? value.trim() : "";
}

function normalizeMemoContent(value) {
    return typeof value === "string" ? value.trim() : "";
}

/** a list's rows: [{ text, done }], blanks dropped, trimmed */
function normalizeListItems(value) {
    if (!Array.isArray(value)) return [];
    return value
        .map((item) => {
            const text = typeof item === "string" ? item : item?.text;
            return {
                text: typeof text === "string" ? text.trim() : "",
                done: Boolean(item && typeof item === "object" && item.done),
            };
        })
        .filter((item) => item.text.length > 0);
}

function validateListItems(items) {
    if (items.length > LIST_MAX_ITEMS) {
        return `A list can have up to ${LIST_MAX_ITEMS} rows.`;
    }
    if (items.some((item) => item.text.length > LIST_ITEM_MAX_LENGTH)) {
        return `Each list row must be ${LIST_ITEM_MAX_LENGTH} characters or fewer.`;
    }
    return null;
}

function validateMemoLengths({ title = "", content = "" }) {
    if (title.length > MEMO_TITLE_MAX_LENGTH) {
        return `Memo title must be ${MEMO_TITLE_MAX_LENGTH} characters or fewer.`;
    }

    if (content.length > MEMO_CONTENT_MAX_LENGTH) {
        return `Memo content must be ${MEMO_CONTENT_MAX_LENGTH} characters or fewer.`;
    }

    return null;
}

module.exports = {
    MEMO_TITLE_MAX_LENGTH,
    MEMO_CONTENT_MAX_LENGTH,
    LIST_MAX_ITEMS,
    LIST_ITEM_MAX_LENGTH,
    MEMO_KINDS,
    CREATABLE_KINDS,
    normalizeListItems,
    validateListItems,
    normalizeMemoTitle,
    normalizeMemoContent,
    validateMemoLengths,
};
