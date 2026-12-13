// ============================================================================
// LandingPage.tsx: the front door (/welcome). The whole page is the desk:
// real wood under everything, a lined paper card with the headline beside
// the dashboard taped down like a print, then a sheet of paper with the
// three parts, the To-Do list, Review, the Memo Board, the Planner on graph
// paper, "Make it yours" on the cover's leather, and a guest ticket.
// Visitors who aren't signed in arrive here (ProtectedRoute).
// ============================================================================
import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { useAuthContext } from "../context/AuthContext";
import { useTodo } from "../context/TodoContext";
import { Icons } from "../styles/iconLibrary";

import mayaImage from "../assets/maya.webp";
import sampaguitaImage from "../assets/sampaguita.webp";
import bambooImage from "../assets/bamboo.webp";
import riceCropImage from "../assets/rice-crop.webp";
import anahawImage from "../assets/anahaw.webp";
import bougainvilleaImage from "../assets/bougainvillea.webp";
import strawHatImage from "../assets/strawhat.webp";
import dashboardShot from "../assets/landing/dashboard.webp";
import dashboardDarkShot from "../assets/landing/dashboard-dark.webp";
import todoShot from "../assets/landing/todo.webp";
import reviewShot from "../assets/landing/review.webp";
import statsShot from "../assets/landing/stats.webp";
import memoBoardShot from "../assets/landing/memoboard.webp";
import plannerShot from "../assets/landing/planner.webp";
import settingsShot from "../assets/landing/settings.webp";

import "./LandingPage.css";

/** a screenshot as a print taped to the desk */
const Print: React.FC<{ src: string; alt: string; tilt?: number; dark?: boolean; className?: string }> = ({
    src,
    alt,
    tilt = 0,
    dark = false,
    className = "",
}) => (
    <figure className={`lp-print ${dark ? "lp-print--dark" : ""} ${className}`} style={{ transform: `rotate(${tilt}deg)` }}>
        <span className="lp-tape lp-tape--left" aria-hidden="true" />
        <span className="lp-tape lp-tape--right" aria-hidden="true" />
        <img src={src} alt={alt} loading="lazy" />
    </figure>
);

/** the maker's links, shown as stitched leather buttons in the footer */
const SOCIAL_LINKS = [
    {
        label: "GitHub",
        href: "https://github.com/SeanPincas",
        path: "M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.69-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z",
    },
    {
        label: "Facebook",
        href: "https://www.facebook.com/seanedward.pincas",
        path: "M14 8.5V6.8c0-.8.2-1.3 1.4-1.3H17V2.2c-.3 0-1.3-.2-2.5-.2-2.5 0-4.2 1.5-4.2 4.3v2.2H7.5v3.7h2.8V22H14v-9.8h2.8l.4-3.7H14Z",
    },
    {
        label: "Portfolio",
        href: "https://seanpincas-portfolio.vercel.app/#contact",
        path: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.9 6h-2.95a15.6 15.6 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.9 8ZM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82A13.6 13.6 0 0 1 12 4.04ZM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26Zm.82 2h2.95c.32 1.25.78 2.45 1.38 3.56A8 8 0 0 1 5.08 16Zm2.95-8H5.08a8 8 0 0 1 4.33-3.56A15.6 15.6 0 0 0 8.03 8ZM12 19.96A14 14 0 0 1 10.09 16h3.82A14 14 0 0 1 12 19.96ZM14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4Zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8 8 0 0 1-4.33 3.56ZM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38Z",
    },
];

/** one taped link per section, in page order */
const NAV_LINKS = [
    { href: "#about", label: "About" },
    { href: "#features", label: "Features" },
    { href: "#benefits", label: "Benefits" },
    { href: "#personalized", label: "Personalized" },
    { href: "#try", label: "Try it" },
];

const todayLabel = () => new Date().toLocaleDateString([], { weekday: "long", month: "short", day: "numeric" });

const LandingPage: React.FC = () => {
    const { isAuthenticated } = useAuthContext();
    const { openModal } = useTodo();
    const navigate = useNavigate();

    // phones & tablets: the section links and Log in / Register fold into a burger menu
    const [menuOpen, setMenuOpen] = useState(false);
    const headerRef = useRef<HTMLElement>(null);

    useEffect(() => {
        if (!menuOpen) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") setMenuOpen(false);
        };
        const onPointer = (e: PointerEvent) => {
            if (!headerRef.current?.contains(e.target as Node)) setMenuOpen(false);
        };
        const onResize = () => {
            if (window.innerWidth > 900) setMenuOpen(false);
        };
        document.addEventListener("keydown", onKey);
        document.addEventListener("pointerdown", onPointer);
        window.addEventListener("resize", onResize);
        return () => {
            document.removeEventListener("keydown", onKey);
            document.removeEventListener("pointerdown", onPointer);
            window.removeEventListener("resize", onResize);
        };
    }, [menuOpen]);

    const closeMenu = () => setMenuOpen(false);

    // while the landing page is open, the page scrollbar is a cream paper
    // ribbon: a cover-coloured one would vanish against the leather cover
    useEffect(() => {
        document.body.classList.add("lp-body");
        return () => document.body.classList.remove("lp-body");
    }, []);

    // "Get Started": the login / register page, where a visitor picks a guest
    // notebook or a real account (or straight in, if already signed in)
    const getStarted = () => navigate(isAuthenticated ? "/" : "/login");

    const startLabel = isAuthenticated ? "Open my notebook" : "Get Started";

    return (
        <div className="lp texture-desk">
            {/* the top of the page is the notebook's cover: leather, stitched */}
            <div className="lp-cover texture-leather">
            {/* ---------------- TOP ---------------- */}
            <header className="lp-top" ref={headerRef}>
                <Link to="/welcome" className="lp-ribbon" aria-label="ToDoHi home">
                    <span className="lp-ribbon-label">
                        ToDoHi<span className="lp-heart" aria-hidden="true">♥</span>
                    </span>
                </Link>
                <button
                    type="button"
                    className="lp-burger"
                    aria-label={menuOpen ? "Close menu" : "Open menu"}
                    aria-expanded={menuOpen}
                    aria-controls="lp-menu"
                    onClick={() => setMenuOpen((open) => !open)}
                >
                    {menuOpen ? <Icons.Close aria-hidden="true" /> : <Icons.Menu aria-hidden="true" />}
                </button>
                <div id="lp-menu" className={`lp-menu${menuOpen ? " is-open" : ""}`}>
                <nav className="lp-nav" aria-label="Sections">
                    {NAV_LINKS.map((link) => (
                        <a key={link.href} href={link.href} className="lp-tape-link" onClick={closeMenu}>
                            {link.label}
                        </a>
                    ))}
                </nav>
                <div className="lp-top-actions">
                    {isAuthenticated ? (
                        <button type="button" className="lp-btn lp-btn--green" onClick={() => navigate("/")}>
                            Open my notebook
                        </button>
                    ) : (
                        <>
                            <Link to="/login" className="lp-btn lp-btn--tan">
                                Log in
                            </Link>
                            <Link to="/register" className="lp-btn lp-btn--tan">
                                Register
                            </Link>
                        </>
                    )}
                </div>
                </div>
            </header>

            {/* ---------------- HERO ---------------- */}
            <section className="lp-hero">
                <img src={sampaguitaImage} alt="" className="lp-sticker lp-sprig" aria-hidden="true" />
                <div className="lp-card lp-paper">
                    <span className="lp-tape lp-tape--top" aria-hidden="true" />
                    <p className="lp-date">{todayLabel()}</p>
                    <h1>
                        Get your day out of your head and <span className="lp-highlight">onto paper.</span>
                    </h1>
                    <p className="lp-lead">
                        A to-do list, a memo board and a daily planner, bound in one notebook. Tick things off, pin notes
                        to cork, and lay your hours out on a dial.
                    </p>
                    <div className="lp-actions">
                        <button type="button" className="lp-btn lp-btn--green lp-btn--big" onClick={getStarted}>
                            {startLabel}
                        </button>
                    </div>
                    {!isAuthenticated && (
                        <p className="lp-scribble">
                            <svg width="46" height="30" viewBox="0 0 46 30" aria-hidden="true">
                                <path d="M44 26C26 28 12 20 10 4M10 4l-5 8M10 4l6 7" />
                            </svg>
                            try as guest · no sign-up · resets every 24 hours
                        </p>
                    )}
                </div>
                <div className="lp-hero-shot">
                    <img src={mayaImage} alt="" className="lp-sticker lp-bird" aria-hidden="true" />
                    <Print
                        src={dashboardShot}
                        tilt={1.2}
                        alt="The ToDoHi dashboard: the to-do list and memos on the left page; stats tickets, the daily planner dial and this week's chart on the right page"
                    />
                </div>
            </section>
            </div>

            {/* ---------------- ABOUT: a letter taped to the desk ---------------- */}
            <section id="about" className="lp-section lp-about-wrap" aria-labelledby="lp-about-title">
                <article className="lp-about lp-paper">
                    <img src={bambooImage} alt="" className="lp-sticker lp-bamboo" aria-hidden="true" />
                    <span className="lp-tape lp-tape--left" aria-hidden="true" />
                    <span className="lp-tape lp-tape--right" aria-hidden="true" />
                    <h2 id="lp-about-title" className="lp-about-title">About ToDoHi</h2>
                    <p>
                        ToDoHi is a to-do list, a memo board and a daily planner bound into one notebook. You tick tasks
                        off with a pen stroke, pin notes to cork, and lay out your day on a dial.
                    </p>
                    <p>
                        Instead of another grey dashboard, every page, button and card is drawn to look like the real
                        thing: a leather cover, ruled pages, washi tape and pins on a wooden desk.
                    </p>
                    <p className="lp-signature">
                        Made by{" "}
                        <a href="https://seanpincas-portfolio.vercel.app/#contact" target="_blank" rel="noopener noreferrer">
                            Sean Pincas
                        </a>
                    </p>
                </article>
            </section>

            {/* ---------------- FEATURES: a torn sheet of paper, then each part up close ---------------- */}
            <div id="features" className="lp-band lp-band--sheet">
                <section className="lp-section" aria-labelledby="lp-features-title">
                    <h2 id="lp-features-title" className="lp-tape-title">Features</h2>
                    <p className="lp-band-sub">What's inside the notebook</p>
                    <div className="lp-cards">
                        <article className="lp-index lp-index--green">
                            <span className="lp-washi" aria-hidden="true" />
                            <h3>To-Do list</h3>
                            <p>
                                Tasks with a category and a colour. Drag them into order, tick them off. Whatever's left at
                                your reset hour waits in <b>Review Last Active Day</b>: repeat it, or let it go.
                            </p>
                        </article>
                        <article className="lp-index lp-index--violet">
                            <span className="lp-washi" aria-hidden="true" />
                            <h3>Memo Board</h3>
                            <p>
                                A cork board for everything that isn't a task: memos, lists, photos, polaroids and stickers.
                                Drag them anywhere, turn them, resize them.
                            </p>
                        </article>
                        <article className="lp-index lp-index--amber">
                            <span className="lp-washi" aria-hidden="true" />
                            <h3>Daily Planner</h3>
                            <p>
                                Your hours on a 24-hour dial. When two plans clash, it shows you the overlap and lets you
                                choose who keeps the time. Save a good day as a routine.
                            </p>
                        </article>
                    </div>
                </section>
            </div>

            {/* ---------------- THE TO-DO LIST ---------------- */}
            <section className="lp-section lp-split lp-split--reverse lp-has-sticker">
                <img src={riceCropImage} alt="" className="lp-sticker lp-rice" aria-hidden="true" />
                <div className="lp-copy lp-copy--on-wood">
                    <h2>A list you'll enjoy ticking off.</h2>
                    <p>
                        Every task carries its category and its own colour line. Tabs split them into{" "}
                        <b>All, Ongoing, Done and Missed</b>, filters narrow them down, and you drag them into the order
                        you'll do them.
                    </p>
                    <p>Tick one and it gets crossed off, then slides away.</p>
                </div>
                <Print
                    src={todoShot}
                    tilt={1.4}
                    className="lp-wide"
                    alt="The To-Do List: tabs for All, Ongoing, Done and Missed, tasks with category and status, Filters, and an Add Task button"
                />
            </section>

            {/* ---------------- REVIEW ---------------- */}
            <section className="lp-section lp-split">
                <Print
                    src={reviewShot}
                    tilt={-1.2}
                    alt="Review Last Active Day: yesterday's tasks with Done and Missed tags, and Repeat All, Repeat Selected and Delete All buttons"
                />
                <div className="lp-copy lp-copy--on-wood">
                    <h2>Nothing slips through the cracks.</h2>
                    <p>
                        When your day ends at the hour you choose, whatever's left waits for you in{" "}
                        <b>Review Last Active Day</b>. Bring tasks back as fresh ones, or let them go. Everything else is
                        kept in the Task Archive for 30 days.
                    </p>
                    <Print
                        src={statsShot}
                        tilt={1.5}
                        className="lp-small"
                        alt="Stats tickets: done today, day streak, memos and missed last day, with the full stats panel open"
                    />
                </div>
            </section>

            {/* ---------------- MEMO BOARD ---------------- */}
            <section className="lp-section lp-stack">
                <div className="lp-note">
                    <span className="lp-pin" aria-hidden="true" />
                    <h2>Pin it where you'll actually see it.</h2>
                    <p>
                        Memos and lists, photos, polaroids with a caption in marker, and cut-out stickers. Drag them
                        anywhere, turn them, resize them, and letter the name plate your way.
                    </p>
                </div>
                <Print
                    src={memoBoardShot}
                    tilt={-0.6}
                    alt="The Memo Board: memos, a torn-page list and a picture pinned on cork under a marker-on-paper name plate"
                />
            </section>

            {/* ---------------- PLANNER: on graph paper ---------------- */}
            <div className="lp-band lp-band--graph">
                <section className="lp-section lp-split">
                    <div className="lp-torn lp-paper">
                        <h2>See your hours. Keep your streak.</h2>
                        <p>
                            Every plan is a slice of the day. Two plans clash? You choose who keeps the time. Tick off{" "}
                            <b>at least 80%</b> of a day's plans and it joins your streak, and yesterday stays open for one
                            more day.
                        </p>
                        <p>
                            Save a good day as a <b>routine</b> and reuse it with one click.
                        </p>
                        <span className="lp-stamp" aria-hidden="true">
                            80% = STREAK
                        </span>
                    </div>
                    <Print
                        src={plannerShot}
                        tilt={-1}
                        className="lp-wide"
                        alt="The Daily Planner: plan presets on the left, the 24-hour dial in the middle, today's plans with times on the right"
                    />
                </section>
            </div>

            {/* ---------------- BENEFITS: a ticked checklist ---------------- */}
            <section id="benefits" className="lp-section" aria-labelledby="lp-benefits-title">
                <div className="lp-checklist lp-paper">
                    <img src={bougainvilleaImage} alt="" className="lp-sticker lp-bougainvillea" aria-hidden="true" />
                    <h2 id="lp-benefits-title" className="lp-checklist-title">Why it helps</h2>
                    <ul className="lp-benefits">
                        <li className="lp-benefit">
                            <svg className="lp-tick" viewBox="0 0 28 28" aria-hidden="true">
                                    <rect x="3" y="3" width="22" height="22" rx="3" />
                                    <path d="M7 15l5 5 10-13" />
                                </svg>
                            <div>
                                <h3>One notebook, not three apps</h3>
                                <p>Tasks, notes and your schedule sit side by side, and a task can carry its own memo and plan.</p>
                            </div>
                        </li>
                        <li className="lp-benefit">
                            <svg className="lp-tick" viewBox="0 0 28 28" aria-hidden="true">
                                    <rect x="3" y="3" width="22" height="22" rx="3" />
                                    <path d="M7 15l5 5 10-13" />
                                </svg>
                            <div>
                                <h3>Nothing gets forgotten</h3>
                                <p>Unfinished tasks wait for you in Review Last Active Day, and the Task Archive keeps the last 30 days.</p>
                            </div>
                        </li>
                        <li className="lp-benefit">
                            <svg className="lp-tick" viewBox="0 0 28 28" aria-hidden="true">
                                    <rect x="3" y="3" width="22" height="22" rx="3" />
                                    <path d="M7 15l5 5 10-13" />
                                </svg>
                            <div>
                                <h3>See where your time goes</h3>
                                <p>The planner's 24-hour dial and the weekly charts show how your hours were really spent.</p>
                            </div>
                        </li>
                        <li className="lp-benefit">
                            <svg className="lp-tick" viewBox="0 0 28 28" aria-hidden="true">
                                    <rect x="3" y="3" width="22" height="22" rx="3" />
                                    <path d="M7 15l5 5 10-13" />
                                </svg>
                            <div>
                                <h3>Small wins add up</h3>
                                <p>Streak tickets count the days you kept most of your plans, so progress is something you can see.</p>
                            </div>
                        </li>
                        <li className="lp-benefit">
                            <svg className="lp-tick" viewBox="0 0 28 28" aria-hidden="true">
                                    <rect x="3" y="3" width="22" height="22" rx="3" />
                                    <path d="M7 15l5 5 10-13" />
                                </svg>
                            <div>
                                <h3>Calm to look at</h3>
                                <p>Paper, leather and wood instead of a grey dashboard, with a dark mode for late nights.</p>
                            </div>
                        </li>
                        <li className="lp-benefit">
                            <svg className="lp-tick" viewBox="0 0 28 28" aria-hidden="true">
                                    <rect x="3" y="3" width="22" height="22" rx="3" />
                                    <path d="M7 15l5 5 10-13" />
                                </svg>
                            <div>
                                <h3>Fits any screen</h3>
                                <p>Phone, tablet or desktop: the notebook rearranges itself to fit.</p>
                            </div>
                        </li>
                    </ul>
                </div>
            </section>

            {/* ---------------- PERSONALIZED: on the cover's leather ---------------- */}
            <div id="personalized" className="lp-band lp-band--leather texture-leather">
                <img src={strawHatImage} alt="" className="lp-sticker lp-hat" aria-hidden="true" />
                <section className="lp-section" aria-labelledby="lp-personal-title">
                    <h2 id="lp-personal-title" className="lp-tape-title lp-tape-title--alt">Personalized</h2>
                    <div className="lp-split lp-split--top">
                        <div className="lp-col">
                            <Print
                                src={settingsShot}
                                tilt={-1.4}
                                alt="User Settings, Appearance: book cover colours, table woods, bookmark, wallpaper, frame and name plate, with live previews"
                            />
                            <p className="lp-caption">
                                Pick the leather, the desk, the bookmark ribbon, the memo board's frame and wallpaper, and
                                how its name is lettered. Previews show it before you save.
                            </p>
                        </div>
                        <div className="lp-col lp-col--wide">
                            <Print
                                src={dashboardDarkShot}
                                tilt={1.2}
                                dark
                                alt="The dashboard in dark mode: a black leather notebook with slate pages on a dark wood desk"
                            />
                            <p className="lp-caption">
                                <b>After dark</b>, the notebook turns black leather on dark wood, with chalk-white writing.
                                Its own look, not a dimmed one.
                            </p>
                        </div>
                    </div>
                </section>
            </div>

            {/* ---------------- GUEST: an admission ticket ---------------- */}
            <section id="try" className="lp-section lp-ticket-wrap">
                <img src={anahawImage} alt="" className="lp-sticker lp-anahaw" aria-hidden="true" />
                <div className="lp-ticket texture-leather">
                    <div className="lp-ticket-body">
                        <p className="lp-ticket-kicker">ADMIT ONE · GUEST NOTEBOOK</p>
                        <h2>Open it and have a look around.</h2>
                        <p>
                            A sample notebook full of tasks, memos and plans, yours to play with. No sign-up. It resets
                            every 24 hours; make an account when you want to keep yours.
                        </p>
                        <div className="lp-actions">
                            <button type="button" className="lp-btn lp-btn--paper lp-btn--big" onClick={getStarted}>
                                {startLabel}
                            </button>
                            {!isAuthenticated && (
                                <Link to="/register" className="lp-btn lp-btn--outline lp-btn--big">
                                    Make an account
                                </Link>
                            )}
                        </div>
                    </div>
                    <div className="lp-ticket-stub" aria-hidden="true">
                        VALID 24 HOURS · No.0001
                    </div>
                </div>
            </section>

            <footer className="lp-foot">
                <span className="lp-foot-links">
                    <button type="button" onClick={() => openModal("privacyPolicy")}>
                        Privacy Policy
                    </button>
                    <button type="button" onClick={() => openModal("termsConditions")}>
                        Terms &amp; Conditions
                    </button>
                </span>
                <span className="lp-foot-tape">© {new Date().getFullYear()} ToDoHi</span>
                <span className="lp-foot-social">
                    {SOCIAL_LINKS.map((link) => (
                        <a
                            key={link.label}
                            href={link.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="lp-social"
                            aria-label={`${link.label} (opens in a new tab)`}
                            data-tooltip={link.label}
                        >
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <path d={link.path} />
                            </svg>
                        </a>
                    ))}
                </span>
            </footer>
        </div>
    );
};

export default LandingPage;
