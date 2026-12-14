import React, { useEffect, useMemo, useRef, useState } from "react";
import { DAY_PROGRESS, latestDayProgress, type DayProgress } from "../../../utils/linkEvents";
import "./WeeklyCharts.css";

import { Icons } from "../../../styles/iconLibrary";
import { useAuthContext } from "../../../context/AuthContext";
import {
    doneByHour,
    doneVsMissedByDay,
    memosByDay,
    minutesByCategory,
    streakCalendar,
    weekComparison,
} from "../../../utils/chartStats";
import { CALENDAR_WEEKS, useChartHistory } from "./useChartHistory";
import { ChartAsideSlot } from "./ChartAside";
import {
    BestTimeSlide,
    DoneVsMissedSlide,
    MemoActivitySlide,
    StreakCalendarSlide,
    TimeByCategorySlide,
    WeekVsWeekSlide,
} from "./ChartSlides";

/* ==========================================================================
   "This week" index card: a slideshow of reflection charts.
   One chart at a time; ‹ › buttons, dots, arrow keys, or swipe. No autoplay.
   ========================================================================== */

const SLIDES = [
    { id: "donemissed", title: "Done vs missed" },
    { id: "time", title: "Where my time goes" },
    { id: "streak", title: "Streak calendar" },
    { id: "compare", title: "This week vs last" },
    { id: "hours", title: "Best time of day" },
    { id: "memos", title: "Memo activity" },
] as const;

const WeeklyCharts: React.FC = () => {
    const { user } = useAuthContext();
    const { status, history, todayKey, thisWeek, lastWeek } = useChartHistory();
    const [index, setIndex] = useState(0);
    const swipeStart = useRef<number | null>(null);
    // the header's right slot, where a slide's summary is shown
    const [asideSlot, setAsideSlot] = useState<HTMLDivElement | null>(null);

    // today's ticks from the Daily Planner card, live (no server trip)
    const [liveToday, setLiveToday] = useState<DayProgress | null>(latestDayProgress);
    useEffect(() => {
        const onProgress = (event: Event) => setLiveToday((event as CustomEvent<DayProgress>).detail);
        window.addEventListener(DAY_PROGRESS, onProgress);
        return () => window.removeEventListener(DAY_PROGRESS, onProgress);
    }, []);

    const go = (next: number) => setIndex((next + SLIDES.length) % SLIDES.length);

    const data = useMemo(
        () => ({
            doneMissed: doneVsMissedByDay(history.tasks, thisWeek),
            time: minutesByCategory(history.plans, thisWeek),
            calendar: streakCalendar(history.plans, todayKey, CALENDAR_WEEKS, liveToday),
            compare: weekComparison(history, thisWeek, lastWeek),
            memos: memosByDay(history.memos, thisWeek),
            hours: doneByHour(history.tasks, [...lastWeek, ...thisWeek]),
        }),
        [history, thisWeek, lastWeek, todayKey, liveToday]
    );

    const slide = SLIDES[index];

    const renderSlide = () => {
        if (status === "error") return <p className="chart-empty">Couldn't load your week. Try refreshing.</p>;
        if (status === "loading") return <p className="chart-empty">Turning the pages…</p>;
        switch (slide.id) {
            case "donemissed":
                return <DoneVsMissedSlide rows={data.doneMissed} />;
            case "time":
                return <TimeByCategorySlide rows={data.time} />;
            case "streak":
                return (
                    <StreakCalendarSlide
                        weeks={data.calendar}
                        current={user?.stats?.dailyStreak ?? 0}
                        longest={user?.stats?.longestStreak ?? 0}
                    />
                );
            case "compare":
                return <WeekVsWeekSlide metrics={data.compare} />;
            case "memos":
                return <MemoActivitySlide rows={data.memos} />;
            case "hours":
                return <BestTimeSlide hours={data.hours} />;
            default:
                return null;
        }
    };

    return (
        <>
            <div className="index-card-head weekly-charts-head">
                <h3 id="journal-charts" className="weekly-charts-title">
                    <span>This week</span>
                </h3>

                {/* ‹ chart name › in the middle of the header */}
                <div className="weekly-charts-nav">
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon"
                        onClick={() => go(index - 1)}
                        aria-label="Previous chart"
                        data-tooltip="Previous chart"
                    >
                        <Icons.ArrowLeft />
                    </button>
                    <div className="weekly-charts-label">
                        <span className="weekly-charts-name" aria-live="polite">{slide.title}</span>
                        {/* which chart: dots right under its name */}
                        <div className="weekly-charts-dots" role="tablist" aria-label="Charts">
                            {SLIDES.map((s, i) => (
                                <button
                                    type="button"
                                    key={s.id}
                                    role="tab"
                                    aria-selected={i === index}
                                    aria-label={s.title}
                                    data-tooltip={s.title}
                                    className={`weekly-charts-dot ${i === index ? "is-on" : ""}`}
                                    onClick={() => setIndex(i)}
                                />
                            ))}
                        </div>
                    </div>
                    <button
                        type="button"
                        className="btn btn--secondary btn--icon weekly-charts-next"
                        onClick={() => go(index + 1)}
                        aria-label="Next chart"
                        data-tooltip="Next chart"
                    >
                        <Icons.ArrowLeft />
                    </button>
                </div>
                {/* the slide's summary lands here (ChartAside), stacked */}
                <div ref={setAsideSlot} className="weekly-charts-aside" aria-live="polite" />
            </div>

            <div
                className="index-card-body weekly-charts-body"
                role="tabpanel"
                aria-label={slide.title}
                tabIndex={0}
                onKeyDown={(event) => {
                    if (event.key === "ArrowRight") go(index + 1);
                    if (event.key === "ArrowLeft") go(index - 1);
                }}
                onPointerDown={(event) => {
                    if (event.pointerType !== "mouse") swipeStart.current = event.clientX;
                }}
                onPointerUp={(event) => {
                    if (swipeStart.current === null) return;
                    const dx = event.clientX - swipeStart.current;
                    swipeStart.current = null;
                    if (Math.abs(dx) > 40) go(index + (dx < 0 ? 1 : -1));
                }}
            >
                <ChartAsideSlot.Provider value={asideSlot}>
                    <div key={slide.id} className="weekly-charts-slide">
                        {renderSlide()}
                    </div>
                </ChartAsideSlot.Provider>

            </div>
        </>
    );
};

export default WeeklyCharts;
