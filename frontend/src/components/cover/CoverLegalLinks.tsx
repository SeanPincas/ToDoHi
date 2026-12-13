// Privacy Policy · Terms & Conditions, one ruled row under both cover forms.

import { useTodo } from "../../context/TodoContext";

const CoverLegalLinks = () => {
    const { openModal } = useTodo();

    return (
        <p className="type-note cover-legal-links">
            <button type="button" className="btn btn--link" onClick={() => openModal("privacyPolicy")}>
                Privacy Policy
            </button>
            <span className="cover-legal-separator" aria-hidden="true">·</span>
            <button type="button" className="btn btn--link" onClick={() => openModal("termsConditions")}>
                Terms &amp; Conditions
            </button>
        </p>
    );
};

export default CoverLegalLinks;
