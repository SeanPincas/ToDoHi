//                                         TODO CONTEXT (GLOBAL STORE)
// =====================================================================================================
// This file controls ALL logic for Tasks/Todo feature:
// - Fetch tasks from backend
// - Add/update/delete tasks
// - Drag & Drop reordering
// - Filtering (All, Today, Completed, Failed)
// - MODALS (Add / Edit / View / DeleteConfirm)
// =====================================================================================================

import { announce, MEMOS_CHANGED, PLANS_CHANGED, TASKS_CHANGED } from "../utils/linkEvents";
import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import type { Task } from "../api/taskApi.ts";
import { useAuthContext } from "./AuthContext";
import { useToast } from "./ToastContext";

import {
    getAllTasks,
    createTask,
    updateTask as apiUpdateTask,
    deleteTask as apiDeleteTask,
    reorderTaskPositions
} from "../api/taskApi.ts";
import { isTaskFromPreviousCycle } from "../utils/repeatReview";

// ------------------------------ MODAL TYPES --------------------------------------
export type ModalType = "add" | "presets" | "edit" | "view" | "deleteConfirm" | "repeat" | "repeatConfirm" | "taskArchive" | "privacyPolicy" | "termsConditions";

// What the modal state looks like
interface ModalState {
    isOpen: boolean;
    type: ModalType | null;
    data?: any; // can hold task object for view/edit/delete
}

// ------------------------------ CONTEXT TYPE --------------------------------------
interface TodoContextType {
    tasks: Task[];
    todayTasks: Task[];
    loading: boolean;

    // CRUD
    fetchTasks: () => Promise<void>;
    addTask: (data: Partial<Task>) => Promise<Task>;
    updateTask: (taskId: string, updates: Partial<Task>) => Promise<void>;
    /** resolves false when it failed (the user has been told with a toast) */
    deleteTask: (taskId: string) => Promise<boolean>;

    // Drag & Drop reorder
    reorderTasks: (orderedList: Task[]) => Promise<void>;

    // Filters
    filterAll: Task[];
    filterPending: Task[];
    filterCompleted: Task[];
    filterFailed: Task[];

    // MODALS
    modal: ModalState;
    openModal: (type: ModalType, data?: any) => void;
    closeModal: () => void;
}

// ------------------------------ CREATE CONTEXT -------------------------------------
const TodoContext = createContext<TodoContextType | null>(null);

// ------------------------------ CUSTOM HOOK ----------------------------------------
export const useTodo = () => {
    const ctx = useContext(TodoContext);
    if (!ctx) throw new Error("useTodo must be used inside <TodoProvider>");
    return ctx;
};

// ====================================================================================
//                                   PROVIDER START                                    
// ====================================================================================
export const TodoProvider = ({ children }: { children: ReactNode }) => {
    const { token, user, loading: authLoading, refreshUser } = useAuthContext();
    const toast = useToast();

    // =================================================================================================
    //                                       REACT STATES
    // =================================================================================================
    const [tasks, setTasks] = useState<Task[]>([]);
    const [loading, setLoading] = useState<boolean>(false);

    // -------------------------- MODAL STATE --------------------------
    const [modal, setModal] = useState<ModalState>({
        isOpen: false,
        type: null,
        data: null
    });

    // =================================================================================================
    //                                       MODAL CONTROL
    // =================================================================================================

    const openModal = (type: ModalType, data: any = null) => {
        setModal({
            isOpen: true,
            type,
            data
        });
    };

    const closeModal = () => {
        setModal({
            isOpen: false,
            type: null,
            data: null
        });
    };

    // =================================================================================================
    //                                      FETCH TASKS FROM BACKEND
    // =================================================================================================
    const fetchTasks = async () => {
        if (!token) {
            setTasks([]);
            return;
        }

        try {
            setLoading(true);
            const data = await getAllTasks();

            const sorted = data.sort((a, b) => a.orderIndex - b.orderIndex);

            setTasks(sorted);
        } catch (error) {
            console.error("[TodoContext] Error Fetching Tasks:", error);
            toast.error("Couldn't load your tasks", "Check your connection.", { label: "Try again", onClick: () => fetchTasks() });
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (authLoading) return;

        if (!token || !user) {
            setTasks([]);
            return;
        }

        fetchTasks();
    }, [authLoading, token, user?._id]);

    // memos and plans can change tasks on the server: reload when they do
    useEffect(() => {
        if (!token) return;
        const reload = () => { fetchTasks(); };
        window.addEventListener(MEMOS_CHANGED, reload);
        window.addEventListener(PLANS_CHANGED, reload);
        return () => {
            window.removeEventListener(MEMOS_CHANGED, reload);
            window.removeEventListener(PLANS_CHANGED, reload);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, user?._id]);

    // =================================================================================================
    //                                   FILTERING LOGIC
    // =================================================================================================
    const resetHour = user?.preference?.resetHour ?? 0;
    const currentCycleTasks = tasks.filter((task) => !isTaskFromPreviousCycle(task, resetHour));

    const todayTasks = currentCycleTasks.filter((task) =>
        task.status === "pending" || task.status === "completed" || task.status === "failed"
    );

    const filterAll = currentCycleTasks.filter((task) => task.status !== "failed");
    const filterPending = currentCycleTasks.filter(t => t.status === "pending");
    const filterCompleted = currentCycleTasks.filter(t => t.status === "completed");
    const filterFailed = currentCycleTasks.filter(t => t.status === "failed" || t.isExpired);

    // =================================================================================================
    //                                   ADD NEW TASK
    // =================================================================================================
    const addTask = async (data: Partial<Task>): Promise<Task> => {
        try {
            const newTask = await createTask(data);

            setTasks(prev =>
                [...prev, newTask].sort((a, b) => a.orderIndex - b.orderIndex)
            );
            await refreshUser();
            return newTask;
        } catch (error) {
            console.error("[TodoContext] Error Creating Task:", error);
            throw error;
        }
    };

    // =================================================================================================
    //                                   UPDATE TASK
    // =================================================================================================
    const updateTask = async (taskId: string, updates: Partial<Task>) => {
        try {
            const updated = await apiUpdateTask(taskId, updates);

            setTasks(prev =>
                prev.map(t => (t._id === taskId ? { ...t, ...updated } : t))
            );
            await refreshUser();
            // its memo / plan may have changed too (listeners skip what isn't theirs)
            const before = tasks.find((t) => t._id === taskId);
            announce(TASKS_CHANGED, {
                taskId,
                noteChanged: updates.description !== undefined && updates.description !== before?.description,
                hasPlan: Boolean((updated as { linkedPlanId?: string } | undefined)?.linkedPlanId ?? (before as { linkedPlanId?: string } | undefined)?.linkedPlanId),
            });
        } catch (error) {
            console.error("[TodoContext] Error Updating Task:", error);
            toast.error("Couldn't save the task", "Your change wasn't saved. Try again.");
        }
    };

    // =================================================================================================
    //                                   DELETE TASK
    // =================================================================================================
    const deleteTask = async (taskId: string) => {
        try {
            const gone = tasks.find((t) => t._id === taskId) as { linkedPlanId?: string } | undefined;
            await apiDeleteTask(taskId);

            setTasks(prev => prev.filter(t => t._id !== taskId));

            await refreshUser();
            // a plan's task takes its plan with it; memos are untouched
            announce(TASKS_CHANGED, { taskId, deleted: true, hasPlan: Boolean(gone?.linkedPlanId) });
            return true;
        } catch (error) {
            console.error("[TodoContext] Error deleting task:", error);
            toast.error("Couldn't delete the task", "Check your connection and try again.");
            return false;
        }
    };

    // =================================================================================================
    //                                   REORDER TASKS
    // =================================================================================================
    const reorderTasks = async (reorderedSubset: Task[]) => {

        // Build a map from reordered subset
        const reorderedMap = new Map(
            reorderedSubset.map((task, index) => [task._id, index])
        );

        // Rebuild Full task list order
        const fullOrderedTasks = [...tasks].sort((a, b) => {
            const aIndex = reorderedMap.get(a._id);
            const bIndex = reorderedMap.get(b._id);

            // Tasks in the active filter come first, reordered
            if (aIndex !== undefined && bIndex !== undefined) {
                return aIndex - bIndex;
            }

            // which ever comes first
            if (aIndex !== undefined) return -1;
            if (bIndex !== undefined) return 1;

            // Tasks not in filter keep relative order
            return a.orderIndex - b.orderIndex;
        });

        // Extract Full orderIds
        const orderIds = fullOrderedTasks.map(task => task._id);
        // show the new order straight away (no jump back to the old spot while
        // it saves); put the old order back if saving fails
        const previous = tasks;
        setTasks(
            fullOrderedTasks.map((task, index) => ({
                ...task,
                orderIndex: index,
            }))
        );
        try {
            await reorderTaskPositions(orderIds);
        } catch (error) {
            console.error("[TodoContext] Error Reordering Tasks:", error);
            toast.error("Couldn't save the new order", "The list went back to how it was.");
            setTasks(previous);
        }
    };

    // =================================================================================================
    //                                PROVIDER VALUE
    // =================================================================================================
    return (
        <TodoContext.Provider
            value={{
                tasks,
                todayTasks,
                loading,
                fetchTasks,
                addTask,
                updateTask,
                deleteTask,
                reorderTasks,

                filterAll,
                filterPending,
                filterCompleted,
                filterFailed,

                modal,
                openModal,
                closeModal,
            }}
        >
            {children}
        </TodoContext.Provider>
    );
};
