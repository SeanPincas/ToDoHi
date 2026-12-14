import {
    // ---------------- BASIC ACTIONS ----------------
    PiPlus,
    PiMinus,
    PiPalette,
    PiFlipHorizontal,
    PiListBulletsDuotone,
    PiImageDuotone,
    PiCameraDuotone,
    PiStickerDuotone,
    PiStackDuotone,
    PiArrowClockwise,
    PiArrowCounterClockwise,
    PiTrash,
    PiPencilSimple,
    PiX,
    PiPaperPlaneTilt,
    PiFunnelSimple,
    PiSunHorizon,
    PiMoonStars,
    PiCloudMoon,

    // ---------------- CHECK / STATUS ----------------
    PiCheckCircle,
    PiCircle,
    PiCheckSquare,
    PiCheckSquareOffset,
    PiCheck,

    // ---------------- NAV / MENU ----------------
    PiList,
    PiArrowUp,
    PiArrowsDownUp,
    PiCaretDown,
    PiDotsSixVerticalBold,
    PiArrowLeft,

    // ---------------- USER / SETTINGS ----------------
    PiGearSix,
    PiUser,
    PiLock,
    PiClockCountdown,
    PiEye,
    PiEyeSlash,

    // ---------------- PRODUCTIVITY ----------------
    PiListChecks,
    PiListDashes,
    PiCalendar,
    PiNotebookDuotone,
    PiArrowsClockwise,
    PiListPlus,
    PiSquaresFour,
    PiNote,

    // ---------------- FEEDBACK / ALERT ----------------
    PiWarningCircle,
    PiInfo,
    PiArrowUUpLeft,
    PiQuestionMark,
    PiWarningOctagon,

    // ---------------- EXTRA ICONS REQUESTED ----------------
    PiHouseDuotone,
    PiNoteDuotone,
    PiLeafDuotone,
    PiHeartbeatDuotone,
    PiPlantDuotone,
    PiFireDuotone,
    PiSunDuotone,
    PiMoon,
    PiPushPin,
    PiTarget,
    PiStar,
    PiChatCircleDotsDuotone,
    PiBatteryFullDuotone,
    PiHandWaving,
    PiPower,
    PiShapes,
    PiArchiveDuotone,
    PiTShirt,
    PiSidebarSimple,
    PiChartBar
} from "react-icons/pi";

// ============================================================================
// ICON MAP
// Usage: <Icons.Delete /> instead of importing icon sets directly
// ============================================================================

export const Icons = {
    // ---------------- BASIC CRUD ----------------
    Add: PiPlus,
    Minus: PiMinus,
    Palette: PiPalette,
    Reset: PiArrowCounterClockwise,
    Flip: PiFlipHorizontal, // mirror a picture
    BulletList: PiListBulletsDuotone, // a List board item
    Image: PiImageDuotone, // an Image board item
    Camera: PiCameraDuotone, // a Polaroid board item
    Sticker: PiStickerDuotone, // a Sticker board item
    Stack: PiStackDuotone, // stacking order (z-index)
    Rotate: PiArrowClockwise,
    Delete: PiTrash,
    Edit: PiPencilSimple,
    Close: PiX,
    Send: PiPaperPlaneTilt, // send a message (notebook helper)
    Filter: PiFunnelSimple,
    // parts of the day (Daily Planner dial)
    Sunset: PiSunHorizon,
    MoonStars: PiMoonStars,
    CloudMoon: PiCloudMoon,

    // ---------------- CHECKBOX / STATUS ----------------
    Check: PiCheckCircle,
    Uncheck: PiCircle,
    CheckboxDeleteTick: PiCheckSquare,
    CheckboxOffset: PiCheckSquareOffset,
    Confirm: PiCheck,

    // ---------------- NAVIGATION ----------------
    Menu: PiList,
    ArrowUp: PiArrowUp,
    ArrowsDownUp: PiArrowsDownUp,
    DropdownArrow: PiCaretDown,
    Drag: PiDotsSixVerticalBold, // the six-dot grip (rearrange, drag handles)
    ArrowLeft: PiArrowLeft,

    // ---------------- USER / SETTINGS ----------------
    Settings: PiGearSix,
    User: PiUser,
    Lock: PiLock,
    Clock: PiClockCountdown,
    ShowPassword: PiEye,
    HidePassword: PiEyeSlash,

    // ---------------- PRODUCTIVITY ----------------
    Todo: PiListChecks,
    ListDashes: PiListDashes,
    ListPlus: PiListPlus,
    SquaresFour: PiSquaresFour,
    Note: PiNote,
    Planner: PiCalendar,
    Notebook: PiNotebookDuotone,
    Repeat: PiArrowsClockwise,

    // ---------------- ALERTS / FEEDBACK ----------------
    Warning: PiWarningCircle,
    Info: PiInfo,
    Stats: PiChartBar, // the Stats page (phone tab bar, More menu)
    Undo: PiArrowUUpLeft,
    Question: PiQuestionMark,
    Alert: PiWarningOctagon,

    // ---------------- ADDITIONAL PHOSPHOR SET ----------------
    Home: PiHouseDuotone,
    Memo: PiNoteDuotone, // a sticky memo note (not a pencil: that reads as "edit")
    TimeSearch: PiClockCountdown,
    Leaf: PiLeafDuotone,
    Heartbeat: PiHeartbeatDuotone,
    BranchLeaf: PiPlantDuotone,
    Flame: PiFireDuotone,
    WarningRed: PiWarningCircle,
    Recycle: PiArrowsClockwise,
    Sun: PiSunDuotone,
    HalfMoon: PiMoon,
    Calendar: PiCalendar,
    Pin: PiPushPin,
    TrashCan: PiTrash,
    QuestionMark: PiQuestionMark,
    Target: PiTarget,
    Star: PiStar,
    Candle: PiFireDuotone,
    CloudDialogue: PiChatCircleDotsDuotone,
    Assistant: PiChatCircleDotsDuotone, // the notebook helper's round button
    BatteryFull: PiBatteryFullDuotone,
    PlusSign: PiPlus,
    List: PiList,
    HandWaving: PiHandWaving,
    Off: PiPower,
    Shapes: PiShapes,
    Archive: PiArchiveDuotone,
    Shirt: PiTShirt,
    Sidebar: PiSidebarSimple
};
