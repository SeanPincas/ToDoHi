import React from "react";
import { ChartAside } from "./ChartAside";
import chocoHillsImage from "../../../assets/choco-hills.webp";
import rockImage from "../../../assets/rock.webp";
import GuideButton from "../../common/guide/GuideButton";
import bambooImage from "../../../assets/bamboo.webp";
import riceCropImage from "../../../assets/rice-crop.webp";

import { Icons } from "../../../styles/iconLibrary";
import { inkFor } from "../../../utils/categoryInk";
import { CATEGORY_LABELS, type TaskCategory } from "../../../utils/taskUtils";
import {
    formatMinutes,
    hourLabel,
    type CategoryMinutes,
    type DoneMissedDay,
    type HourCount,
    type MemoDay,
    type StreakCell,
    type WeekMetric,
} from "../../../utils/chartStats";

/* ==========================================================================
   The five "This week" slides. Drawn in plain HTML/SVG with the notebook's
   ink colours (no chart library), so they read like a journal page.
   ========================================================================== */

const categoryLabel = (category: string) =>
    CATEGORY_LABELS[category as TaskCategory] ?? category.charAt(0).toUpperCase() + category.slice(1);

const Empty: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="chart-empty">{children}</p>;

// ------------------------------ 1. DONE VS MISSED ------------------------------
export const DoneVsMissedSlide: React.FC<{ rows: DoneMissedDay[] }> = ({ rows }) => {
    const done = rows.reduce((s, r) => s + r.done, 0);
    const missed = rows.reduce((s, r) => s + r.missed, 0);
    const max = Math.max(1, ...rows.map((r) => Math.max(r.done, r.missed)));

    return (
        <div className="chart-slide chart-donemissed">
            <ChartAside>
                <span className="chart-aside-row"><span className="chart-key chart-key--done" /> <b>{done}</b> done</span>
                <span className="chart-aside-row"><span className="chart-key chart-key--missed" /> <b>{missed}</b> missed</span>
            </ChartAside>
            {done + missed === 0 ? (
                <Empty>No finished or missed tasks in the last 7 days yet.</Empty>
            ) : (
                <div className="chart-bars" role="img" aria-label={`Last 7 days: ${done} tasks done, ${missed} missed`}>
                    {/* Bamboo sticker, standing between the first two days */}
                    <div
                        aria-hidden="true"
                        className="chart-donemissed-sticker sticker sticker--placed"
                        style={{ backgroundImage: `url(${bambooImage})` }}
                    />
                    {rows.map(({ day, done: d, missed: m }) => (
                        <div
                            key={day.key}
                            className={`chart-bars-day chart-bars-day--grouped ${day.isToday ? "is-today" : ""}`}
                            data-tooltip={`${day.isToday ? "Today" : day.weekday}\nDone: ${d}\nMissed: ${m}`}
                        >
                            <div className="chart-bars-pair">
                                <span className="chart-bar chart-bar--done" style={{ height: `${(d / max) * 100}%` }} />
                                <span className="chart-bar chart-bar--missed" style={{ height: `${(m / max) * 100}%` }} />
                            </div>
                            <span className="chart-bars-label">{day.isToday ? "Today" : day.weekday}</span>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

// ------------------------------ 2. WHERE MY TIME GOES ------------------------------
export const TimeByCategorySlide: React.FC<{ rows: CategoryMinutes[] }> = ({ rows }) => {
    const total = rows.reduce((s, r) => s + r.minutes, 0);
    const max = Math.max(1, ...rows.map((r) => r.minutes));

    return (
        <div className="chart-slide chart-time">
            <ChartAside>
                <span className="chart-aside-row"><b>{formatMinutes(total)}</b> planned</span>
                <span className="chart-aside-row is-note">last 7 days</span>
            </ChartAside>
            {rows.length === 0 ? (
                <Empty>Plan your days in the Daily Planner to see where your time goes.</Empty>
            ) : (
                <ul className="chart-hbars">
                    {rows.map((row) => (
                        <li key={row.category} className="chart-hbar-row">
                            <span className="chart-hbar-label">
                                <span className="chart-dot" style={{ background: inkFor(row.category) }} />
                                {categoryLabel(row.category)}
                            </span>
                            <span className="chart-hbar-track">
                                <span
                                    className="chart-hbar-fill"
                                    style={{ width: `${(row.minutes / max) * 100}%`, background: inkFor(row.category) }}
                                />
                            </span>
                            <span className="chart-hbar-value">
                                {formatMinutes(row.minutes)} <small>{Math.round(row.share * 100)}%</small>
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

// ------------------------------ 3. STREAK CALENDAR ------------------------------
const STATE_LABEL: Record<StreakCell["state"], string> = {
    completed: "planned and completed",
    planned: "planned, not completed",
    empty: "nothing planned",
    today: "today",
    future: "",
};

export const StreakCalendarSlide: React.FC<{ weeks: StreakCell[][]; current: number; longest: number }> = ({
    weeks,
    current,
    longest,
}) => {
    // GitHub-style heatmap: one row per weekday (labels on the left), one
    // column per week, oldest on the left. grid-auto-flow: column fills each
    // week top to bottom, so the cells go in week by week.
    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const cellDate = (cell: StreakCell) => {
        const [y, m, d] = cell.key.split("-").map(Number);
        return new Date(y, m - 1, d).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
    };

    // the longest streak, ringed in red: the latest unbroken run of done days
    // that is as long as the "longest" stamp (if the longest run is older than
    // the weeks shown, the longest run that is shown, the latest if tied)
    const longestRun = (() => {
        const runs: string[][] = [];
        let run: string[] = [];
        for (const cell of weeks.flat()) {
            if (cell.done) run.push(cell.key);
            else if (run.length) {
                runs.push(run);
                run = [];
            }
        }
        if (run.length) runs.push(run);
        const shownBest = Math.max(0, ...runs.map((r) => r.length));
        const target = Math.min(longest, shownBest);
        const latest = [...runs].reverse().find((r) => r.length >= target && r.length > 1);
        return new Set(latest ?? []);
    })();

    return (
        <div className="chart-slide chart-streak">
            {/* LEFT: the heatmap, the legend under it */}
            <div className="chart-streak-map">
                <div
                    className="chart-heatmap"
                    // when the card is narrow the heatmap scrolls sideways:
                    // open it on the latest weeks (the right end), once
                    ref={(el) => {
                        if (el && !el.dataset.scrolled) {
                            el.scrollLeft = el.scrollWidth;
                            el.dataset.scrolled = "1";
                        }
                    }}
                    style={{ "--heat-weeks": weeks.length } as React.CSSProperties}
                    role="img"
                    aria-label={`Streak calendar: current streak ${current} days, longest ${longest} days`}
                >
                    {weekdays.map((d) => (
                        <span key={d} className="chart-heatmap-day">{d}</span>
                    ))}
                    {weeks.map((week) =>
                        week.map((cell) => (
                            <span
                                key={cell.key}
                                className={`chart-heatmap-cell is-${cell.state} ${cell.state === "today" && cell.done ? "is-done" : ""} ${longestRun.has(cell.key) ? "in-longest" : ""}`}
                                data-tooltip={cell.state === "future" ? undefined : `${cellDate(cell)} · ${STATE_LABEL[cell.state]}${longestRun.has(cell.key) ? " · longest streak" : ""}`}
                            />
                        ))
                    )}
                </div>
                <ul className="chart-legend chart-heatmap-legend">
                    <li><span className="chart-heatmap-key is-completed" /> completed</li>
                    <li><span className="chart-heatmap-key is-planned" /> planned</li>
                    <li><span className="chart-heatmap-key is-empty" /> no plan</li>
                    <li><span className="chart-heatmap-key is-today" /> today</li>
                    {longestRun.size > 0 && <li><span className="chart-heatmap-key in-longest" /> longest</li>}
                    <li className="chart-legend-guide"><GuideButton guide="streak" /></li>
                </ul>
            </div>

            {/* RIGHT: a cluster of circles: the streak (biggest, orange), the
                longest (green, lower left) and the Rock sticker (lower right) */}
            <div className="chart-streak-cluster">
                <div className="chart-streak-stamp chart-streak-stamp--current">
                    <span className="chart-streak-value">
                        <Icons.Flame aria-hidden="true" className="chart-streak-flame" />
                        <b>{current}</b>
                    </span>
                    <small>day streak</small>
                </div>
                <div className="chart-streak-stamp chart-streak-stamp--best">
                    <b>{longest}</b>
                    <small>longest</small>
                </div>
                <div
                    aria-hidden="true"
                    className="chart-streak-sticker sticker sticker--placed"
                    style={{ backgroundImage: `url(${rockImage})` }}
                />
            </div>
        </div>
    );
};

// ------------------------------ 4. THIS WEEK VS LAST ------------------------------
export const WeekVsWeekSlide: React.FC<{ metrics: WeekMetric[] }> = ({ metrics }) => (
    <div className="chart-slide chart-compare">
        {/* Chocolate Hills sticker, floating in the empty space under the labels */}
        <div
            aria-hidden="true"
            className="chart-compare-sticker sticker sticker--placed"
            style={{ backgroundImage: `url(${chocoHillsImage})` }}
        />
        <table className="chart-compare-table">
            <thead>
                <tr>
                    <th scope="col"><span className="sr-only">Measure</span></th>
                    <th scope="col">This week</th>
                    <th scope="col">Last week</th>
                    <th scope="col"><span className="sr-only">Change</span></th>
                </tr>
            </thead>
            <tbody>
                {metrics.map((m) => {
                    const show = (value: number | null) => (value === null ? "—" : `${value}${m.unit ?? ""}`);
                    // a word (top category, busiest day): no change column
                    if (m.thisText !== undefined) {
                        return (
                            <tr key={m.id} className="is-word">
                                <th scope="row">{m.label}</th>
                                <td><b>{m.thisText}</b></td>
                                <td>{m.lastText ?? "—"}</td>
                                <td className="chart-compare-change is-same" />
                            </tr>
                        );
                    }
                    const measured = m.thisWeek !== null && m.lastWeek !== null;
                    // one decimal at most (done per day), no float noise
                    const diff = measured ? Math.round((m.thisWeek! - m.lastWeek!) * 10) / 10 : 0;
                    const better = !measured || diff === 0 ? "same" : (diff > 0) !== Boolean(m.lowerIsBetter) ? "better" : "worse";
                    return (
                        <tr key={m.id}>
                            <th scope="row">{m.label}</th>
                            <td><b>{show(m.thisWeek)}</b></td>
                            <td>{show(m.lastWeek)}</td>
                            <td className={`chart-compare-change is-${better}`}>
                                {!measured ? "" : diff === 0 ? "=" : `${diff > 0 ? "▲" : "▼"} ${Math.abs(diff)}${m.unit ?? ""}`}
                            </td>
                        </tr>
                    );
                })}
            </tbody>
        </table>
    </div>
);

// ------------------------------ 6. BEST TIME OF DAY ------------------------------
/** tasks finished per hour of the day (last 14 days): 24 thin bars */
export const BestTimeSlide: React.FC<{ hours: HourCount[] }> = ({ hours }) => {
    const total = hours.reduce((s, h) => s + h.count, 0);
    const max = Math.max(1, ...hours.map((h) => h.count));
    const peak = hours.reduce((best, h) => (h.count > best.count ? h : best), hours[0]);

    return (
        <div className="chart-slide chart-hours">
            <ChartAside>
                {total > 0 ? (
                    <span className="chart-aside-row">
                        best <b>{hourLabel(peak.hour)}</b>
                    </span>
                ) : null}
                <span className="chart-aside-row is-note">last 14 days</span>
            </ChartAside>
            {total === 0 ? (
                <Empty>Finish a few tasks to see the time of day you get the most done.</Empty>
            ) : (
                <div className="chart-hours-plot" role="img" aria-label={`Most tasks finished around ${hourLabel(peak.hour)}`}>
                    <div className="chart-hours-bars">
                        {hours.map((h) => (
                            <span
                                key={h.hour}
                                className={`chart-hours-bar ${h.hour === peak.hour ? "is-peak" : ""}`}
                                style={{ height: `${(h.count / max) * 100}%` }}
                                data-tooltip={`${hourLabel(h.hour)}\n${h.count} ${h.count === 1 ? "task" : "tasks"} done`}
                            />
                        ))}
                    </div>
                    <div className="chart-hours-axis" aria-hidden="true">
                        {[0, 6, 12, 18].map((hour) => (
                            <span key={hour} style={{ left: `${(hour / 24) * 100}%` }}>
                                {hourLabel(hour)}
                            </span>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

// ------------------------------ 5. MEMO ACTIVITY ------------------------------
export const MemoActivitySlide: React.FC<{ rows: MemoDay[] }> = ({ rows }) => {
    const total = rows.reduce((s, r) => s + r.count, 0);
    // at least 4 tall, so one memo is a short stack and a busy day a tall rainbow
    const max = Math.max(4, ...rows.map((r) => r.count));

    return (
        <div className="chart-slide chart-memos">
            <ChartAside>
                <span className="chart-aside-row">
                    <Icons.Memo aria-hidden="true" className="chart-summary-icon" /> <b>{total}</b> {total === 1 ? "memo" : "memos"}
                </span>
                <span className="chart-aside-row is-note">last 7 days</span>
            </ChartAside>
            <div className="chart-bars" role="img" aria-label={`${total} memos written in the last 7 days`}>
                {/* Rice crop sticker, standing between the first two days (like the bamboo) */}
                <div
                    aria-hidden="true"
                    className="chart-memos-sticker sticker sticker--placed"
                    style={{ backgroundImage: `url(${riceCropImage})` }}
                />
                {rows.map(({ day, count, memos }) => (
                    <div
                        key={day.key}
                        className={`chart-bars-day chart-bars-day--grouped ${day.isToday ? "is-today" : ""}`}
                        data-tooltip={`${day.isToday ? "Today" : day.weekday}\n${count} ${count === 1 ? "memo" : "memos"}${memos
                            .map((memo) => (memo.title ? `\n• ${memo.title}` : ""))
                            .join("")}`}
                    >
                        <div className="chart-bars-pair">
                            {/* one bar per day: a stack of little memo papers, each in its own colour */}
                            <span className="chart-bar chart-bar--memo" style={{ height: `${(count / max) * 100}%` }}>
                                {count > 0 && <span className="chart-memo-count">{count}</span>}
                                {memos.map((memo, i) => (
                                    <span
                                        key={i}
                                        className="chart-bar-piece"
                                        style={{ "--memo-paper": memo.color || "#fff6c9" } as React.CSSProperties}
                                    />
                                ))}
                            </span>
                        </div>
                        <span className="chart-bars-label">{day.isToday ? "Today" : day.weekday}</span>
                    </div>
                ))}
            </div>
        </div>
    );
};
