// ============================================================================
// SignedInModals.tsx: the task and memo modals, which only a signed-in
// notebook can open. AppRouter loads this file only once someone is signed
// in, so visitors on the landing or login page don't download them.
// (The Privacy / Terms modal stays in AppRouter: the landing page uses it.)
// ============================================================================
import React from "react";

import AddTaskModal from "../../todo/AddTaskModal";
import TaskPresetModal from "../../todo/TaskPresetModal";
import ViewTaskModal from "../../todo/ViewTaskModal";
import EditTaskModal from "../../todo/EditTaskModal";
import DeleteConfirmModal from "./DeleteConfirmModal";
import RepeatTaskModal from "./RepeatTaskModal";
import RepeatConfirmModal from "./RepeatConfirmModal";
import TaskArchiveModal from "./TaskArchiveModal";
import AddMemoModal from "../../memo/AddMemoModal";
import AddImageModal from "../../memo/AddImageModal";
import ViewMemoModal from "../../memo/ViewMemoModal";
import DeleteConfirmMemoModal from "../../memo/DeleteConfirmMemoModal";
import AssistantWidget from "../../assistant/AssistantWidget";

const SignedInModals: React.FC = () => (
    <>
        {/* tasks */}
        <TaskPresetModal />
        <AddTaskModal />
        <ViewTaskModal />
        <EditTaskModal />
        <DeleteConfirmModal />
        <RepeatTaskModal />
        <RepeatConfirmModal />
        <TaskArchiveModal />

        {/* memos */}
        <AddMemoModal />
        <AddImageModal />
        <ViewMemoModal />
        <DeleteConfirmMemoModal />

        {/* the notebook helper: round button + chat (shows only when the backend has it on) */}
        <AssistantWidget />
    </>
);

export default SignedInModals;
