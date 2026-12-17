"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, Flame, LockKeyhole, Minus, Sparkles, Trophy } from "lucide-react";
import type { readBoard } from "@/lib/schedule";
import type { StreakDayStatus } from "@/lib/streak";
import { MonthPopoverPicker } from "@/components/DatePickers";

type Board = Awaited<ReturnType<typeof readBoard>>;
type Course = Board["courses"][number];

const dayLabels: Record<StreakDayStatus, string> = {
  complete: "Đủ cữ",
  missing: "Chưa đủ cữ",
  today: "Còn cữ hôm nay",
  planned: "Đến lịch sau",
  off: "Không có lịch",
};

const weekdays = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const monthFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", month: "long", year: "numeric" });
const fullDate = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", dateStyle: "full" });
const shortDate = new Intl.DateTimeFormat("vi-VN", { timeZone: "UTC", dateStyle: "short" });
const calendarDate = (date: string) => new Date(`${date}T00:00:00Z`);

function weekdayIndex(date: string) {
  return (calendarDate(date).getUTCDay() + 6) % 7; // 0 = T2 ... 6 = CN
}

function getCurrentWeekStrip(days: Course["days"], today: string) {
  const todayIdx = days.findIndex(day => day.date === today);
  if (todayIdx === -1) return null;
  const mondayOffset = weekdayIndex(today);
  const startOfWeek = todayIdx - mondayOffset;

  return weekdays.map((label, col) => {
    const entry = days[startOfWeek + col];
    return {
      label,
      date: entry?.date ?? null,
      status: entry?.status ?? ("off" as StreakDayStatus),
      isToday: entry?.date === today,
    };
  });
}

function StreakCalendar({
  course,
  today,
  month,
  onMonthChange,
}: {
  course: Course;
  today: string;
  month: string;
  onMonthChange: (month: string) => void;
}) {
  const [selectedDate, setSelectedDate] = useState("");
  const first = calendarDate(course.days[0].date);
  const selected = course.days.find(day => day.date === selectedDate);
  const offset = weekdayIndex(course.days[0].date);

  function shift(amount: number) {
    const target = calendarDate(`${month}-01`);
    target.setUTCMonth(target.getUTCMonth() + amount);
    if (target.getUTCFullYear() >= 1 && target.getUTCFullYear() <= 9999) {
      onMonthChange(target.toISOString().slice(0, 7));
    }
  }

  return (
    <section
      className="streak-calendar"
      aria-label="Lịch chuỗi ngày"
      aria-busy={course.days[0].date.slice(0, 7) !== month}
    >
      <header className="calendar-heading">
        <h2>
          <CalendarDays size={19} aria-hidden="true" />
          {monthFormat.format(first)}
        </h2>
        <div className="actions calendar-controls">
          <button type="button" className="secondary" aria-label="Tháng trước" onClick={() => shift(-1)}>
            <ChevronLeft size={17} />
          </button>
          <MonthPopoverPicker value={month} today={today} onChange={onMonthChange} />
          <button type="button" className="secondary" aria-label="Tháng sau" onClick={() => shift(1)}>
            <ChevronRight size={17} />
          </button>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              onMonthChange(today.slice(0, 7));
              setSelectedDate(today);
            }}
          >
            Hôm nay
          </button>
        </div>
      </header>

      <div className="calendar-weekdays" aria-hidden="true">
        {weekdays.map(day => (
          <span key={day}>{day}</span>
        ))}
      </div>

      <ol className="calendar-days">
        {course.days.map((day, index) => {
          const col = (offset + index) % 7;
          const isComplete = day.status === "complete";
          const prevComplete = isComplete && col > 0 && course.days[index - 1]?.status === "complete";
          const nextComplete = isComplete && col < 6 && course.days[index + 1]?.status === "complete";
          const chainClass = isComplete
            ? prevComplete && nextComplete
              ? "streak-mid"
              : prevComplete
                ? "streak-end"
                : nextComplete
                  ? "streak-start"
                  : "streak-single"
            : "";

          return (
            <li
              key={day.date}
              className={`calendar-day calendar-${day.status} ${chainClass}`.trim()}
              style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
            >
              <button
                type="button"
                aria-pressed={day.date === selectedDate}
                aria-current={day.date === today ? "date" : undefined}
                onClick={() => setSelectedDate(day.date)}
              >
                <span className="sr-only">
                  {fullDate.format(calendarDate(day.date))} · {dayLabels[day.status]}
                </span>
                <span className="day-number" aria-hidden="true">
                  {calendarDate(day.date).getUTCDate()}
                </span>
                <span className="day-marker" aria-hidden="true">
                  {day.status === "complete" && <Check size={13} strokeWidth={3} />}
                  {day.status === "missing" && <Minus size={13} strokeWidth={2.7} />}
                  {day.status === "today" && <span className="today-dot" />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <ul className="calendar-legend" aria-label="Chú thích lịch">
        <li>
          <span className="legend-pill legend-complete" aria-hidden="true" />
          Đủ cữ (nối chuỗi)
        </li>
        <li>
          <span className="legend-pill legend-today" aria-hidden="true" />
          Còn cữ hôm nay
        </li>
        <li>
          <span className="legend-pill legend-missing" aria-hidden="true" />
          Chưa đủ cữ
        </li>
      </ul>

      {selected && (
        <p className="calendar-selection" role="status">
          <strong>{fullDate.format(calendarDate(selected.date))}</strong> · {dayLabels[selected.status]}
        </p>
      )}
    </section>
  );
}

function CourseSelector({
  courses,
  selected,
  names,
  onSelect,
}: {
  courses: Course[];
  selected: Course;
  names: Map<string, string>;
  onSelect: (scheduleId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const selectedPerson = names.get(selected.profileId) ?? "";
  const selectedInitial = selectedPerson.trim().at(0)?.toUpperCase() ?? "?";

  return (
    <div className="course-picker" ref={ref}>
      <span className="course-picker-label">Đợt thuốc đang xem</span>
      <button
        type="button"
        className="course-picker-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(prev => !prev)}
      >
        <span className="course-picker-avatar" aria-hidden="true">{selectedInitial}</span>
        <span className="course-picker-summary">
          <strong>{selected.name}</strong>
          <small>{selectedPerson} · Từ {shortDate.format(calendarDate(selected.start))}</small>
        </span>
        <span className={`course-picker-badge${selected.streak > 0 ? " has-streak" : ""}`}>
          <Flame size={13} aria-hidden="true" />
          {selected.streak} ngày
        </span>
        <ChevronDown
          size={16}
          aria-hidden="true"
          className={`course-picker-chevron${open ? " picker-chevron-open" : ""}`}
        />
      </button>

      {open && (
        <ul id={menuId} role="listbox" aria-label="Chọn đợt thuốc" className="course-picker-menu">
          {courses.map(entry => {
            const personName = names.get(entry.profileId) ?? "";
            const initial = personName.trim().at(0)?.toUpperCase() ?? "?";
            const isSelected = entry.scheduleId === selected.scheduleId;
            return (
              <li key={entry.scheduleId} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  className={`course-picker-option${isSelected ? " is-selected" : ""}`}
                  onClick={() => {
                    onSelect(entry.scheduleId);
                    setOpen(false);
                  }}
                >
                  <span className="course-picker-avatar" aria-hidden="true">{initial}</span>
                  <span className="course-picker-summary">
                    <strong>{entry.name}</strong>
                    <small>{personName} · Từ {shortDate.format(calendarDate(entry.start))}</small>
                  </span>
                  <span className={`course-picker-badge${entry.streak > 0 ? " has-streak" : ""}`}>
                    <Flame size={12} aria-hidden="true" />
                    {entry.streak}
                  </span>
                  <span className="course-picker-check" aria-hidden="true">
                    {isSelected && <Check size={16} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function CourseStreaks({
  board,
  month,
  onMonthChange,
}: {
  board: Board;
  month: string;
  onMonthChange: (month: string) => void;
}) {
  const [courseId, setCourseId] = useState("");
  const course =
    board.courses.find(entry => entry.scheduleId === courseId) ??
    board.courses.find(entry => entry.phase === "active" && entry.streak > 0) ??
    board.courses.find(entry => entry.phase === "active") ??
    board.courses[0];

  if (!course) {
    return (
      <section className="workspace-panel empty">
        <CalendarDays size={26} aria-hidden="true" />
        <h2>Chưa có chuỗi ngày</h2>
        <p>Thêm lịch thuốc để bắt đầu theo dõi từng đợt.</p>
      </section>
    );
  }

  const names = new Map(board.profiles.map(profile => [profile.id, profile.displayName]));
  const phaseText = { upcoming: "Sắp bắt đầu", active: "Đang theo dõi", finished: "Đã kết thúc" }[course.phase];
  const todayEntry = course.days.find(day => day.date === board.today);
  const isLit = todayEntry?.status === "complete" || (course.phase === "finished" && course.streak > 0);
  const weekStrip = getCurrentWeekStrip(course.days, board.today);
  const nextMilestone = course.milestones.find(m => !m.reached);
  const goalProgress = nextMilestone ? Math.min(100, Math.round((course.best / nextMilestone.days) * 100)) : 100;

  let statusHint: string;
  if (course.phase === "upcoming") {
    statusHint = `Đợt thuốc bắt đầu từ ${shortDate.format(calendarDate(course.start))}.`;
  } else if (course.phase === "finished") {
    statusHint = `Hoàn thành đợt với chuỗi ${course.streak} ngày liên tiếp.`;
  } else if (todayEntry?.status === "complete") {
    statusHint = "Tuyệt vời! Hôm nay đã uống đủ cữ để giữ lửa.";
  } else if (course.streak > 0) {
    statusHint = `Uống đủ cữ hôm nay để nâng chuỗi lên ${course.streak + 1} ngày.`;
  } else {
    statusHint = "Ghi nhận đủ các cữ hôm nay để bắt đầu chuỗi ngày mới.";
  }

  return (
    <div className="workspace-panel streak-workspace">
      <div className="streak-toolbar">
        <CourseSelector
          courses={board.courses}
          selected={course}
          names={names}
          onSelect={setCourseId}
        />
      </div>

      <div className="streak-layout">
        <section
          className={`streak-record${isLit ? " streak-lit" : " streak-idle"}`}
          aria-label="Tiến độ chuỗi ngày"
        >
          <div className="streak-course-heading">
            <div>
              <h2>{course.name}</h2>
              <p>
                {names.get(course.profileId)} · {phaseText}
              </p>
            </div>
            <span className={`streak-phase-pill${isLit ? " is-lit" : ""}`}>
              {isLit ? "Đã giữ lửa" : phaseText}
            </span>
          </div>

          {/* Duolingo-style Hero Flame + Big Counter */}
          <div className="streak-hero">
            <div className="streak-flame-badge" aria-hidden="true">
              <Flame size={42} strokeWidth={1.9} fill="currentColor" fillOpacity={isLit ? 0.28 : 0.1} />
            </div>
            <div className="streak-hero-copy">
              <p className="streak-number">
                <strong>{course.streak}</strong>
                <span>ngày liên tiếp</span>
              </p>
              <p className="streak-counter-label">{statusHint}</p>
            </div>
          </div>

          {/* 7-Day Current Week Strip (T2 -> CN) */}
          {weekStrip && (
            <div className="streak-week-card" aria-label="Tiến độ tuần này">
              <ol className="streak-week-list">
                {weekStrip.map((day, idx) => {
                  const prevDone = day.status === "complete" && idx > 0 && weekStrip[idx - 1]?.status === "complete";
                  const nextDone = day.status === "complete" && idx < 6 && weekStrip[idx + 1]?.status === "complete";
                  return (
                    <li
                      key={day.label}
                      className={`week-day week-${day.status}${day.isToday ? " week-is-today" : ""}${prevDone ? " week-link-left" : ""}${nextDone ? " week-link-right" : ""}`}
                    >
                      <span className="week-label">{day.label}</span>
                      <span className="week-dot" aria-label={`${day.label}: ${dayLabels[day.status]}`}>
                        {day.status === "complete" ? (
                          <Check size={15} strokeWidth={3} aria-hidden="true" />
                        ) : day.status === "missing" ? (
                          <Minus size={14} strokeWidth={2.5} aria-hidden="true" />
                        ) : day.status === "today" ? (
                          <span className="week-today-pulse" aria-hidden="true" />
                        ) : null}
                      </span>
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

          {/* Next Milestone Goal Progress */}
          {course.milestones.length > 0 && (
            <div className="streak-goal">
              <div className="streak-goal-header">
                <span className="streak-goal-title">
                  {nextMilestone ? (
                    <>
                      <Sparkles size={15} aria-hidden="true" />
                      Mục tiêu tiếp theo: <strong>{nextMilestone.days} ngày</strong>
                    </>
                  ) : (
                    <>
                      <Trophy size={15} aria-hidden="true" />
                      Đã đạt tất cả cột mốc!
                    </>
                  )}
                </span>
                {nextMilestone && (
                  <span className="streak-goal-count">
                    {Math.min(course.best, nextMilestone.days)}/{nextMilestone.days}
                  </span>
                )}
              </div>
              <div className="streak-goal-track" aria-hidden="true">
                <div className="streak-goal-fill" style={{ width: `${goalProgress}%` }} />
              </div>
            </div>
          )}

          <div className="streak-stats">
            <p>
              Chuỗi dài nhất
              <strong>{course.best} ngày</strong>
            </p>
            <p>
              Tổng ngày đủ cữ
              <strong>{course.completedDays} ngày</strong>
            </p>
          </div>

          {course.milestones.length > 0 && (
            <div className="streak-milestones">
              <h3>Huy hiệu đạt được</h3>
              <ul>
                {course.milestones.map(milestone => (
                  <li key={milestone.days} className={milestone.reached ? "milestone-reached" : undefined}>
                    <div className="milestone-medal">
                      {milestone.reached ? (
                        <Trophy size={22} aria-hidden="true" />
                      ) : (
                        <LockKeyhole size={18} aria-hidden="true" />
                      )}
                    </div>
                    <strong>{milestone.days} ngày</strong>
                    <span>{milestone.reached ? "Đã đạt" : "Chưa mở"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <StreakCalendar
          key={course.scheduleId}
          course={course}
          today={board.today}
          month={month}
          onMonthChange={onMonthChange}
        />
      </div>
    </div>
  );
}
