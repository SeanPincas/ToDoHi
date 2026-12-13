// ---------------------------- APP ROUTER -----------------------------------
// Centralized route definitions for the app.
// AuthProvider + TodoProvider MUST be inside BrowserRouter so that
// all pages (DashboardPage, MemoPage, etc.) have access to both contexts.

import React, { Suspense, lazy } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

// Each page is fetched the first time it's opened, so a visitor on the
// landing page doesn't download the dashboard's charts or the memo board.
const CoverPage = lazy(() => import("../pages/CoverPage"));
const LandingPage = lazy(() => import("../pages/LandingPage"));
const DashboardPage = lazy(() => import("../pages/DashboardPage"));
const MemoBoardPage = lazy(() => import("../pages/MemoBoardPage"));

/** shown for the moment a page is being fetched */
const PageLoading: React.FC = () => (
    <p role="status" style={{ margin: 0, padding: "40vh 0 0", textAlign: "center", font: '20px "Kalam", cursive', color: "#f3ecdc" }}>
        Opening the notebook…
    </p>
);

import ProtectedRoute from "./ProtectedRoute";
import Layout from "../components/layout/Layout";
import { AuthProvider, useAuthContext } from "../context/AuthContext";
import { QuoteProvider } from "../context/QuoteContext";
import { TodoProvider } from "../context/TodoContext";
import LegalDocumentModal from "../components/common/modals/LegalDocumentModal";
import { MemoProvider } from "../context/MemoContext";
import { ToastProvider } from "../context/ToastContext";
// the task and memo modals: fetched only once someone is signed in
const SignedInModals = lazy(() => import("../components/common/modals/SignedInModals"));

const SignedInModalsWhenReady: React.FC = () => {
    const { isAuthenticated } = useAuthContext();
    if (!isAuthenticated) return null;
    return (
        <Suspense fallback={null}>
            <SignedInModals />
        </Suspense>
    );
};

const AppRouter: React.FC = () => {
    return (
        <BrowserRouter>
            {/* outermost: every other context can raise a toast */}
            <ToastProvider>
            <AuthProvider>
                <QuoteProvider>
                    <TodoProvider>
                        <MemoProvider>
                            <Suspense fallback={<PageLoading />}>
                            <Routes>
                                {/* ---------- Public Routes ---------- */}
                                {/* One cover page for both URLs: it stays mounted while
                                    switching, so only the card turns (no page reload). */}
                                <Route element={<CoverPage />}>
                                    <Route path="/login" element={null} />
                                    <Route path="/register" element={null} />
                                </Route>

                                {/* the front door: what ToDoHi is, a guest notebook, log in */}
                                <Route path="/welcome" element={<LandingPage />} />

                                {/* ---------- Protected Routes ---------- */}
                                <Route element={<ProtectedRoute />}>
                                    <Route
                                        path="/"
                                        element={
                                            <Layout>
                                                <DashboardPage />
                                            </Layout>
                                        }
                                    />

                                    <Route
                                        path="/memoboard"
                                        element={<MemoBoardPage />}
                                    />
                                </Route>

                                {/* ---------- Fallback ---------- */}
                                <Route path="*" element={<Navigate to="/" replace />} />
                            </Routes>
                            </Suspense>

                            {/* ===================================================== */}
                            {/*                   GLOBAL MODALS                       */}
                            {/* ===================================================== */}
                            {/* Privacy / Terms: the landing and login pages use it too */}
                            <LegalDocumentModal />
                            {/* tasks and memos: only for a signed-in notebook */}
                            <SignedInModalsWhenReady />
                        </MemoProvider>
                    </TodoProvider>
                </QuoteProvider>
            </AuthProvider>
            </ToastProvider>
        </BrowserRouter>
    );
};

export default AppRouter;
