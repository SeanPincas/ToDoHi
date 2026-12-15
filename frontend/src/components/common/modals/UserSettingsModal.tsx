// ============================================================================
// UserSettingsModal.tsx: User Settings as a notebook page with divider tabs
// (Account | Preferences | Appearance); each tab's settings on an index card.
// Appearance shows a live preview (the book on its table with the bookmark,
// and the memo board). One Save bar for everything, saying what's unsaved.
// ============================================================================
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icons } from "../../../styles/iconLibrary";
import {
    updateUserPreferences,
    updateUserProfile,
    uploadUserProfilePicture,
} from "../../../api/userApi";
import { useAuthContext } from "../../../context/AuthContext";
import DropdownMenu, { type DropdownOption } from "../dropdownMenu/DropdownMenu";
import type { QuoteCategory, QuoteDelayMinutes } from "../../../utils/quoteUtils";
import { QUOTE_CATEGORIES, QUOTE_DELAY_LABELS, QUOTE_DELAY_OPTIONS } from "../../../utils/quoteUtils";
import GuideButton from "../guide/GuideButton";
import { BOOKMARK_STYLE_LABELS, BOOKMARK_STYLE_OPTIONS, loadBookmarkThemeImage } from "../../../utils/bookmarkStyles";
import corkBoardImage from "../../../assets/cork-board-soft.webp";
import { DEFAULT_FRAME_STYLE, FRAME_STYLE_LABELS, FRAME_STYLE_OPTIONS, loadFrameStyleAsset } from "../../../utils/frameStyles";
import { WALLPAPER_STYLE_LABELS, WALLPAPER_STYLE_OPTIONS, getWallpaperTheme } from "../../../utils/wallpaperStyles";
import { NAME_PLATE_STYLES, DEFAULT_NAME_PLATE_STYLE, normalizeNamePlateStyle } from "../../../utils/namePlateStyles";
import NamePlate from "../../memo/NamePlate";
import {
    COVER_PRESETS,
    DEFAULT_COVER_COLOR,
    applyCoverColor,
    getCoverPresetName,
    normalizeCoverColor,
} from "../../../utils/coverStyles";
import {
    DEFAULT_TABLE_WOOD,
    TABLE_WOODS,
    applyTableWood,
    getTableWood,
    getTableWoodVars,
} from "../../../utils/tableWoodStyles";
import ThemeToggle from "../themeToggle/ThemeToggle";
import ProfilePictureCropModal from "./ProfilePictureCropModal";
import ChangePasswordModal from "./ChangePasswordModal";
import {
    USERNAME_MAX_LENGTH,
    validateUsername,
} from "../../../utils/usernameValidation";
import "./UserSettingsModal.css";
import { profilePictureSrc as toProfilePictureSrc } from "../../../utils/uploadUrl";
import { apiErrorMessage } from "../../../utils/apiError";
import { isAxiosError } from "axios";

/** the server's words for a failed request; our own check's message otherwise */
const errorText = (error: unknown, fallback: string) =>
    error instanceof Error && !isAxiosError(error) ? error.message : apiErrorMessage(error, fallback);

interface Props {
    onClose: () => void;
}

type SettingsTab = "account" | "preferences" | "appearance";

const TABS: { id: SettingsTab; label: string }[] = [
    { id: "account", label: "Account" },
    { id: "preferences", label: "Preferences" },
    { id: "appearance", label: "Appearance" },
];

const RESET_HOUR_OPTIONS: DropdownOption[] = Array.from({ length: 24 }).map((_, i) => ({
    value: String(i),
    label: `${i}:00`,
}));

const QUOTE_OPTIONS: DropdownOption[] = [
    { value: "Random", label: "Random" },
    ...QUOTE_CATEGORIES.filter((category) => category !== "Random").map((category) => ({
        value: category,
        label: category,
    })),
];

const QUOTE_DELAY_DROPDOWN_OPTIONS: DropdownOption[] = QUOTE_DELAY_OPTIONS.map((delay) => ({
    value: String(delay),
    label: QUOTE_DELAY_LABELS[delay],
}));

const BOOKMARK_OPTIONS: DropdownOption[] = BOOKMARK_STYLE_OPTIONS.map((style) => ({
    value: style,
    label: BOOKMARK_STYLE_LABELS[style] ?? style,
}));

const WALLPAPER_OPTIONS: DropdownOption[] = WALLPAPER_STYLE_OPTIONS.map((style) => ({
    value: style,
    label: WALLPAPER_STYLE_LABELS[style] ?? style,
}));

/** a wallpaper's look as a background (its first layers on its base colour) */
const wallpaperPreviewStyle = (id: string): React.CSSProperties => {
    const theme = getWallpaperTheme(id);
    const layers = theme.pageLayers.slice(0, 4);
    return {
        backgroundColor: theme.pageBase,
        backgroundImage: layers.join(", "),
        backgroundSize: layers.map((_, i) => theme.pageSizes?.[i] ?? "cover").join(", "),
        backgroundPosition: layers.map((_, i) => theme.pagePositions?.[i] ?? "center").join(", "),
        backgroundRepeat: layers.map((_, i) => theme.pageRepeats?.[i] ?? "no-repeat").join(", "),
    };
};

const NAME_PLATE_OPTIONS: DropdownOption[] = NAME_PLATE_STYLES.map((s) => ({ value: s.id, label: s.name }));

const FRAME_OPTIONS: DropdownOption[] = FRAME_STYLE_OPTIONS.map((style) => ({
    value: style,
    label: FRAME_STYLE_LABELS[style] ?? style,
}));


const TIME_FORMAT_OPTIONS = [
    { value: "12h", label: "12-hour (2:30 PM)" },
    { value: "24h", label: "24-hour (14:30)" },
];

const UserSettingsModal = ({ onClose }: Props) => {
    const { user, refreshUser, theme, toggleTheme } = useAuthContext();
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [username, setUsername] = useState("");
    const [resetHour, setResetHour] = useState("0");
    const [timeFormat, setTimeFormatDraft] = useState<"12h" | "24h">("12h");
    const [quotePreference, setQuotePreference] = useState<string>("Random");
    const [quoteDelay, setQuoteDelay] = useState<string>("10");
    const [wallpaperStyle, setWallpaperStyle] = useState("wallpaper-1");
    const [frameStyle, setFrameStyle] = useState<string>(DEFAULT_FRAME_STYLE);
    const [bookmarkStyle, setBookmarkStyle] = useState("bookmark-1");
    const [namePlateStyle, setNamePlateStyle] = useState<string>(DEFAULT_NAME_PLATE_STYLE);
    const [tableWood, setTableWood] = useState(() =>
        getTableWood(user?.preference?.tableWood ?? DEFAULT_TABLE_WOOD).id
    );
    const [coverColor, setCoverColor] = useState(() =>
        normalizeCoverColor(user?.preference?.coverColor ?? DEFAULT_COVER_COLOR)
    );
    const [accountMessage, setAccountMessage] = useState("");
    const [preferenceMessage, setPreferenceMessage] = useState("");
    const [accountError, setAccountError] = useState("");
    const [preferenceError, setPreferenceError] = useState("");
    const [cropSource, setCropSource] = useState<string | null>(null);
    const [showChangePasswordModal, setShowChangePasswordModal] = useState(false);
    const [tab, setTab] = useState<SettingsTab>("account");
    const [bookmarkImage, setBookmarkImage] = useState("");
    const [frameImage, setFrameImage] = useState("");
    const [isSaving, setIsSaving] = useState(false);

    // the bookmark pattern for the preview, following the pick
    useEffect(() => {
        let alive = true;
        loadBookmarkThemeImage(bookmarkStyle)
            .then((image) => alive && setBookmarkImage(image))
            .catch((err) => {
                console.warn("[UserSettingsModal] Bookmark preview image failed to load:", err);
                if (alive) setBookmarkImage("");
            });
        return () => {
            alive = false;
        };
    }, [bookmarkStyle]);

    // the frame wood for the memo board preview, following the pick
    useEffect(() => {
        let alive = true;
        loadFrameStyleAsset(frameStyle)
            .then((image) => alive && setFrameImage(image))
            .catch((err) => {
                console.warn("[UserSettingsModal] Frame preview image failed to load:", err);
                if (alive) setFrameImage("");
            });
        return () => {
            alive = false;
        };
    }, [frameStyle]);

    useEffect(() => {
        if (!user) return;

        setUsername(user.username ?? "");
        setResetHour(String(user.preference?.resetHour ?? 0));
        setTimeFormatDraft(user.preference?.timeFormat === "24h" ? "24h" : "12h");
        setQuoteDelay(String(user.preference?.quoteDelay ?? 10));
        setWallpaperStyle(user.preference?.wallpaperStyle ?? "wallpaper-1");
        setFrameStyle(user.preference?.frameStyle ?? DEFAULT_FRAME_STYLE);
        setBookmarkStyle(user.preference?.bookmarkStyle ?? "bookmark-1");
        setNamePlateStyle(normalizeNamePlateStyle(user.preference?.namePlateStyle));
        setCoverColor(normalizeCoverColor(user.preference?.coverColor));
        setTableWood(getTableWood(user.preference?.tableWood).id);

        const selectedQuote = user.preference?.quoteCategory?.[0];
        setQuotePreference(selectedQuote ? selectedQuote : "Random");
    }, [user]);

    // Picks show only in the preview here; the notebook itself changes on Save
    // (handleSave applies the cover, table and theme then).

    // the Theme switch is a pick like the others: the page turns dark or light on Save
    const [themeDraft, setThemeDraft] = useState(theme);
    useEffect(() => setThemeDraft(theme), [theme]);

    const profilePictureSrc = useMemo(
        () => toProfilePictureSrc(user?.profilePicture),
        [user?.profilePicture]
    );

    const handleProfilePicturePick = (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === "string") {
                setCropSource(reader.result);
            }
        };
        reader.readAsDataURL(file);
        event.target.value = "";
    };

    // ---- what changed since the saved settings (drives the Save bar) ----
    const pref = user?.preference;
    const savedQuote = pref?.quoteCategory?.[0] ?? "Random";
    const usernameChanged = username.trim() !== (user?.username ?? "");
    const changed = {
        username: usernameChanged,
        resetHour: resetHour !== String(pref?.resetHour ?? 0),
        timeFormat: timeFormat !== (pref?.timeFormat === "24h" ? "24h" : "12h"),
        quote: quotePreference !== savedQuote || quoteDelay !== String(pref?.quoteDelay ?? 10),
        cover: coverColor !== normalizeCoverColor(pref?.coverColor ?? DEFAULT_COVER_COLOR),
        table: tableWood !== getTableWood(pref?.tableWood ?? DEFAULT_TABLE_WOOD).id,
        bookmark: bookmarkStyle !== (pref?.bookmarkStyle ?? "bookmark-1"),
        wallpaper: wallpaperStyle !== (pref?.wallpaperStyle ?? "wallpaper-1"),
        frame: frameStyle !== (pref?.frameStyle ?? DEFAULT_FRAME_STYLE),
        plate: namePlateStyle !== normalizeNamePlateStyle(pref?.namePlateStyle),
        theme: themeDraft !== theme,
    };
    // (the theme saves itself through toggleTheme, so it isn't one of these)
    const prefsChanged = Object.entries(changed).some(([key, value]) => key !== "username" && key !== "theme" && value);
    const changedNames = [
        changed.username && "username",
        changed.resetHour && "reset hour",
        changed.timeFormat && "time format",
        changed.quote && "quotes",
        changed.cover && "cover",
        changed.table && "table",
        changed.bookmark && "bookmark",
        changed.wallpaper && "wallpaper",
        changed.frame && "frame",
        changed.plate && "name plate",
        changed.theme && "theme",
    ].filter(Boolean) as string[];
    const dirty = changedNames.length > 0;

    const message = accountError || preferenceError || accountMessage || preferenceMessage;
    const isError = Boolean(accountError || preferenceError);
    const clearMessages = () => {
        setAccountError("");
        setAccountMessage("");
        setPreferenceError("");
        setPreferenceMessage("");
    };

    // ---- one Save for everything ----
    const handleSave = async () => {
        if (!dirty || isSaving) return;
        clearMessages();
        setIsSaving(true);
        try {
            if (usernameChanged) {
                const usernameValidation = validateUsername(username);
                if (!usernameValidation.valid) throw new Error(usernameValidation.message);
                if (!usernameValidation.normalized) throw new Error("Username is required.");
                await updateUserProfile({ username: usernameValidation.normalized });
            }
            if (prefsChanged) {
                await updateUserPreferences({
                    resetHour: Number(resetHour),
                    timeFormat,
                    quoteDelay: Number(quoteDelay) as QuoteDelayMinutes,
                    wallpaperStyle,
                    frameStyle,
                    namePlateStyle,
                    bookmarkStyle,
                    coverColor,
                    tableWood,
                    quoteCategory: quotePreference === "Random" ? [] : [quotePreference as QuoteCategory],
                });
            }
            await refreshUser();
            // now the notebook takes the saved cover and table
            if (changed.cover) applyCoverColor(coverColor);
            if (changed.table) applyTableWood(tableWood);
            if (changed.theme) toggleTheme(); // turns the page and saves it
            setPreferenceMessage("Settings saved.");
        } catch (error) {
            console.error("[UserSettingsModal] Failed saving settings:", error);
            setPreferenceError(errorText(error, "Couldn't save your settings. Try again."));
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveProfilePicture = async (file: File) => {
        clearMessages();
        try {
            await uploadUserProfilePicture(file);
            await refreshUser();
            setCropSource(null);
            setAccountMessage("Profile photo updated.");
        } catch (error) {
            console.error("[UserSettingsModal] Failed uploading the profile picture:", error);
            setAccountError(errorText(error, "Couldn't upload the photo."));
        }
    };

    // Escape closes Settings (a card opened over it closes itself first)
    useEffect(() => {
        if (cropSource || showChangePasswordModal) return;
        const onKey = (event: KeyboardEvent) => {
            if (event.key !== "Escape") return;
            if (document.querySelector(".guide-overlay")) return;
            onClose();
        };
        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, [cropSource, showChangePasswordModal, onClose]);

    const findLabel = (options: DropdownOption[], value: string, fallback: string) =>
        options.find((option) => option.value === value)?.label ?? fallback;

    // ---------------- the three tabs' cards ----------------
    // a guest notebook can't change account details (the server refuses them too)
    const isGuest = Boolean(user?.isGuest);

    const accountCard = (
        <div className="settings-card-body settings-account">
            {isGuest && (
                <p className="field-message field-message--hint settings-guest-note">
                    Guest notebooks can't change the username or password.
                </p>
            )}
            <div className="settings-avatar-row">
                <img src={profilePictureSrc} alt="Your profile photo" className="settings-avatar" />
                <div className="settings-avatar-side">
                    <b className="settings-avatar-name">{user?.isGuest ? "Guest" : user?.username}</b>
                    <button
                        type="button"
                        className="btn btn--secondary"
                        // TEMPORARY (testing): guests may change the photo too
                        // (the server allows it for now, routes/userRoute.js)
                        onClick={() => fileInputRef.current?.click()}
                    >
                        <Icons.Edit aria-hidden="true" />
                        <span>Change photo</span>
                    </button>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/gif"
                        className="settings-file-input"
                        onChange={handleProfilePicturePick}
                    />
                </div>
            </div>

            <div className="field">
                <label className="field-label" htmlFor="settings-username">Username</label>
                <div className="field-control">
                    <Icons.User className="field-icon" aria-hidden="true" />
                    <input
                        id="settings-username"
                        className="field-input"
                        value={username}
                        onChange={(event) => {
                            setUsername(event.target.value);
                            clearMessages();
                        }}
                        placeholder="Your username"
                        maxLength={USERNAME_MAX_LENGTH}
                        readOnly={isGuest}
                    />
                </div>
            </div>

            <div className="field">
                <span className="field-label">Password</span>
                <button
                    type="button"
                    className="btn btn--secondary settings-password-btn"
                    disabled={isGuest}
                    onClick={() => {
                        clearMessages();
                        setShowChangePasswordModal(true);
                    }}
                >
                    <Icons.Lock aria-hidden="true" />
                    <span>Change password</span>
                </button>
            </div>
        </div>
    );

    const preferencesCard = (
        <div className="settings-card-body settings-grid">
            <DropdownMenu
                label="Reset Hour"
                labelExtra={<GuideButton guide="reset-hour" />}
                value={`${resetHour}:00`}
                selectedValue={resetHour}
                options={RESET_HOUR_OPTIONS}
                onChange={setResetHour}
                maxHeight={180}
            />
            <DropdownMenu
                label="Time Format"
                value={timeFormat === "24h" ? "24-hour (14:30)" : "12-hour (2:30 PM)"}
                selectedValue={timeFormat}
                options={TIME_FORMAT_OPTIONS}
                onChange={(v) => setTimeFormatDraft(v === "24h" ? "24h" : "12h")}
                maxHeight={120}
            />
            <DropdownMenu
                label="Quote Preference"
                value={findLabel(QUOTE_OPTIONS, quotePreference, "Random")}
                selectedValue={quotePreference}
                options={QUOTE_OPTIONS}
                onChange={setQuotePreference}
                maxHeight={220}
            />
            <DropdownMenu
                label="Quote Delay"
                value={findLabel(QUOTE_DELAY_DROPDOWN_OPTIONS, quoteDelay, "10 Minutes")}
                selectedValue={quoteDelay}
                options={QUOTE_DELAY_DROPDOWN_OPTIONS}
                onChange={setQuoteDelay}
                maxHeight={180}
            />
            <p className="settings-note">The quote shows under the logo on your bookmark, and changes on this delay.</p>
        </div>
    );

    const appearanceCard = (
        <div className="settings-card-body settings-appearance">
            <div className="settings-appearance-controls">
                <div className="settings-swatch-group">
                    <span className="field-label">Book cover</span>
                    <div className="settings-cover-swatches">
                        {COVER_PRESETS.map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                className="settings-cover-swatch texture-leather"
                                style={{ "--leather-cover-base": preset.color } as React.CSSProperties}
                                aria-label={`${preset.name} leather cover`}
                                aria-pressed={coverColor === preset.color}
                                data-tooltip={preset.name}
                                onClick={() => setCoverColor(preset.color)}
                            />
                        ))}
                        <label className="settings-cover-swatch settings-cover-custom" data-tooltip="Custom colour">
                            <input
                                type="color"
                                value={coverColor}
                                aria-label="Custom cover colour"
                                onChange={(event) => setCoverColor(normalizeCoverColor(event.target.value))}
                            />
                            <span aria-hidden="true">+</span>
                        </label>
                    </div>
                    <small className="settings-swatch-name">{getCoverPresetName(coverColor)} · {coverColor}</small>
                </div>

                <div className="settings-swatch-group">
                    <span className="field-label">Table wood</span>
                    <div className="settings-wood-swatches">
                        {TABLE_WOODS.map((wood) => (
                            <button
                                key={wood.id}
                                type="button"
                                className="settings-wood-swatch texture-wood"
                                style={getTableWoodVars(wood.id) as React.CSSProperties}
                                aria-label={`${wood.name} table`}
                                aria-pressed={tableWood === wood.id}
                                data-tooltip={wood.name}
                                onClick={() => setTableWood(wood.id)}
                            />
                        ))}
                    </div>
                    <small className="settings-swatch-name">{getTableWood(tableWood).name}</small>
                </div>

                <div className="settings-grid">
                    <DropdownMenu
                        label="Bookmark"
                        value={findLabel(BOOKMARK_OPTIONS, bookmarkStyle, "Navy Flower")}
                        selectedValue={bookmarkStyle}
                        options={BOOKMARK_OPTIONS}
                        onChange={setBookmarkStyle}
                        maxHeight={220}
                    />
                    <DropdownMenu
                        label="Wallpaper"
                        value={findLabel(WALLPAPER_OPTIONS, wallpaperStyle, "Warm Cream Paper")}
                        selectedValue={wallpaperStyle}
                        options={WALLPAPER_OPTIONS}
                        onChange={setWallpaperStyle}
                        maxHeight={180}
                    />
                    <DropdownMenu
                        label="Frame"
                        value={findLabel(FRAME_OPTIONS, frameStyle, FRAME_STYLE_LABELS[DEFAULT_FRAME_STYLE])}
                        selectedValue={frameStyle}
                        options={FRAME_OPTIONS}
                        onChange={setFrameStyle}
                        maxHeight={180}
                    />
                    <DropdownMenu
                        label="Name plate"
                        value={findLabel(NAME_PLATE_OPTIONS, namePlateStyle, "Engraved brass")}
                        selectedValue={namePlateStyle}
                        options={NAME_PLATE_OPTIONS}
                        onChange={setNamePlateStyle}
                        maxHeight={220}
                    />
                    <div className="settings-theme">
                        <span className="settings-theme-label">
                            <span className="field-label">Theme</span>
                            <GuideButton guide="dark-theme" />
                        </span>
                        <div className="settings-theme-row">
                            <ThemeToggle
                                theme={themeDraft}
                                onToggle={() => setThemeDraft((t) => (t === "light" ? "dark" : "light"))}
                            />
                            <span>{themeDraft === "light" ? "Light" : "Dark"}</span>
                        </div>
                    </div>
                </div>
            </div>

            {/* live previews: the notebook (cover, table, bookmark) and the memo board */}
            <aside className="settings-previews" aria-label="Preview">
                <span className="field-label">Preview</span>
                <div className="settings-preview-table texture-wood" style={getTableWoodVars(tableWood) as React.CSSProperties}>
                    {/* the sidebar bookmark, small: the ribbon in the picked pattern */}
                    <div
                        className="settings-preview-bookmark"
                        style={{ backgroundImage: bookmarkImage ? `url("${bookmarkImage}")` : undefined }}
                        aria-hidden="true"
                    >
                        <i className="settings-preview-bm-stitch settings-preview-bm-stitch--l" />
                        <i className="settings-preview-bm-stitch settings-preview-bm-stitch--r" />
                        <b className="settings-preview-bm-panel settings-preview-bm-panel--logo" />
                        <b className="settings-preview-bm-panel settings-preview-bm-panel--nav" />
                        <b className="settings-preview-bm-panel settings-preview-bm-panel--me" />
                    </div>
                    <div className="settings-preview-book texture-leather" style={{ "--leather-cover-base": coverColor } as React.CSSProperties}>
                        <span className="settings-preview-page" />
                        <span className="settings-preview-page" />
                        <span
                            className="settings-preview-ribbon"
                            style={{ backgroundImage: bookmarkImage ? `url("${bookmarkImage}")` : undefined }}
                            aria-hidden="true"
                        />
                    </div>
                </div>
                <small className="settings-swatch-name settings-preview-caption">
                    {getCoverPresetName(coverColor)} cover · {getTableWood(tableWood).name} · {findLabel(BOOKMARK_OPTIONS, bookmarkStyle, "Navy Flower")}
                </small>

                {/* the memo board: the wallpaper behind, the frame wood around the
                    cork, the name plate on top (all following the picks) */}
                <div className="settings-preview-wall" style={wallpaperPreviewStyle(wallpaperStyle)}>
                    <div
                        className="settings-preview-frame"
                        style={{ backgroundImage: frameImage ? `url("${frameImage}")` : undefined }}
                    >
                        <div className="settings-preview-cork" style={{ backgroundImage: `url(${corkBoardImage})` }}>
                            <NamePlate text="Memo Board" style={namePlateStyle} as="div" className="settings-preview-plate" />
                            <span className="settings-preview-memo" style={{ background: "#fff3c4" }} />
                            <span className="settings-preview-memo" style={{ background: "#dff2d0" }} />
                            <span className="settings-preview-memo" style={{ background: "#f4d6e4" }} />
                        </div>
                    </div>
                </div>
                <small className="settings-swatch-name settings-preview-caption">
                    {findLabel(FRAME_OPTIONS, frameStyle, FRAME_STYLE_LABELS[DEFAULT_FRAME_STYLE])} ·{" "}
                    {findLabel(WALLPAPER_OPTIONS, wallpaperStyle, "Warm Cream Paper")} ·{" "}
                    {findLabel(NAME_PLATE_OPTIONS, namePlateStyle, "Engraved brass")}
                </small>
            </aside>
        </div>
    );

    const titles: Record<SettingsTab, { title: string; icon: React.ReactNode }> = {
        account: { title: "Account", icon: <Icons.User aria-hidden="true" /> },
        preferences: { title: "Preferences", icon: <Icons.Settings aria-hidden="true" /> },
        appearance: { title: "Appearance", icon: <Icons.Palette aria-hidden="true" /> },
    };

    return (
        <>
            {createPortal(
                <div className="settings-overlay" onMouseDown={onClose}>
                    <div
                        className="settings-page"
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="settings-title"
                        onMouseDown={(event) => event.stopPropagation()}
                    >
                        <header className="settings-head">
                            <div className="settings-head-text">
                                <h3 id="settings-title" className="settings-title">
                                    <Icons.Settings aria-hidden="true" />
                                    <span>User Settings</span>
                                </h3>
                                <p className="settings-subtitle">Your profile, sign-in and how your notebook looks.</p>
                            </div>
                            <button type="button" className="btn btn--secondary btn--icon" onClick={onClose} aria-label="Close" data-tooltip="Close">
                                <Icons.Close />
                            </button>
                        </header>

                        {/* divider tabs, like the To-Do list's */}
                        <div className="settings-tabs" role="tablist" aria-label="Settings sections">
                            {TABS.map(({ id, label }) => (
                                <button
                                    key={id}
                                    type="button"
                                    role="tab"
                                    id={`settings-tab-${id}`}
                                    aria-selected={tab === id}
                                    aria-controls="settings-card"
                                    className={`settings-tab settings-tab--${id} ${tab === id ? "is-on" : ""}`}
                                    onClick={() => setTab(id)}
                                >
                                    {label}
                                    {((id === "account" && changed.username) ||
                                        (id === "preferences" && (changed.resetHour || changed.timeFormat || changed.quote)) ||
                                        (id === "appearance" && (changed.cover || changed.table || changed.bookmark || changed.wallpaper || changed.frame || changed.plate))) && (
                                        <i className="settings-tab-dot" aria-label="unsaved changes" />
                                    )}
                                </button>
                            ))}
                        </div>

                        {/* the open tab's settings, on an index card */}
                        <section id="settings-card" className="settings-card" role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
                            <span className="settings-card-hole" aria-hidden="true" />
                            <h4 className="settings-card-title">
                                {titles[tab].icon}
                                <span>{titles[tab].title}</span>
                            </h4>
                            {tab === "account" && accountCard}
                            {tab === "preferences" && preferencesCard}
                            {tab === "appearance" && appearanceCard}
                        </section>

                        {/* one Save for everything */}
                        <footer className="settings-foot">
                            <span className={`settings-foot-status ${message ? (isError ? "is-error" : "is-ok") : dirty ? "is-dirty" : ""}`} role="status">
                                {message || (dirty ? `Not saved yet: ${changedNames.join(", ")}` : "Everything is saved.")}
                            </span>
                            <button type="button" className="btn btn--ghost" onClick={onClose} disabled={isSaving}>
                                <span>{dirty ? "Cancel" : "Close"}</span>
                            </button>
                            <button type="button" className="btn btn--primary" onClick={handleSave} disabled={!dirty || isSaving}>
                                <Icons.Confirm aria-hidden="true" />
                                <span>{isSaving ? "Saving..." : "Save"}</span>
                            </button>
                        </footer>
                    </div>
                </div>,
                document.body
            )}

            {cropSource ? (
                <ProfilePictureCropModal imageSrc={cropSource} onClose={() => setCropSource(null)} onSave={handleSaveProfilePicture} />
            ) : null}

            {showChangePasswordModal ? (
                <ChangePasswordModal
                    onClose={() => setShowChangePasswordModal(false)}
                    onSuccess={(msg) => {
                        clearMessages();
                        setAccountMessage(msg);
                    }}
                />
            ) : null}
        </>
    );
};

export default UserSettingsModal;
