"use client";

import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const MONTHS = [
  "Thg 1", "Thg 2", "Thg 3", "Thg 4",
  "Thg 5", "Thg 6", "Thg 7", "Thg 8",
  "Thg 9", "Thg 10", "Thg 11", "Thg 12",
];

const monthTitleFormat = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "UTC",
  month: "long",
  year: "numeric",
});

function parseIsoDate(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return { year: y, month: m, day: d };
}

function formatIsoDate(year: number, month: number, day: number) {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function formatDisplayDate(date: string) {
  const { year, month, day } = parseIsoDate(date);
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

function formatDisplayMonth(monthStr: string) {
  const [year, month] = monthStr.split("-").map(Number);
  return `Thg ${month}, ${year}`;
}

function useDismiss(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        onClose();
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  return ref;
}

export function DatePopoverPicker({
  value,
  today,
  onChange,
  variant = "inline",
  name,
  placeholder = "Chọn ngày",
  allowClear = false,
  min,
  align = "start",
}: {
  value: string;
  today: string;
  onChange: (date: string) => void;
  variant?: "inline" | "field";
  name?: string;
  placeholder?: string;
  allowClear?: boolean;
  min?: string;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const initial = parseIsoDate(value || min || today);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [choosingMonth, setChoosingMonth] = useState(false);
  const popoverId = useId();
  const containerRef = useDismiss(open, () => {
    setOpen(false);
    setChoosingMonth(false);
  });

  function toggleOpen() {
    if (!open) {
      const current = parseIsoDate(value || min || today);
      setViewYear(current.year);
      setViewMonth(current.month);
      setChoosingMonth(false);
    }
    setOpen(prev => !prev);
  }

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    const y = next.getUTCFullYear();
    if (y >= 1 && y <= 9999) {
      setViewYear(y);
      setViewMonth(next.getUTCMonth() + 1);
    }
  }

  const firstDay = new Date(Date.UTC(viewYear, viewMonth - 1, 1));
  const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
  const startOffset = (firstDay.getUTCDay() + 6) % 7;
  const isField = variant === "field";

  return (
    <div className={`picker-anchor${isField ? " picker-anchor-field" : ""}`} ref={containerRef}>
      {name && <input type="hidden" name={name} value={value} />}
      <button
        type="button"
        className={isField ? "date-field-trigger" : "date-trigger"}
        aria-label={isField ? undefined : "Chọn ngày xem lịch"}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={toggleOpen}
      >
        <CalendarDays size={15} aria-hidden="true" />
        <span className={!value ? "picker-placeholder" : undefined}>
          {value ? formatDisplayDate(value) : placeholder}
        </span>
        {isField && (
          <ChevronDown
            size={14}
            aria-hidden="true"
            className={`picker-field-chevron${open ? " picker-chevron-open" : ""}`}
          />
        )}
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Lịch chọn ngày"
          className={`picker-popover${align === "end" ? " picker-popover-end" : ""}`}
        >
          <div className="picker-header">
            <button
              type="button"
              className="picker-nav"
              aria-label={choosingMonth ? "Năm trước" : "Tháng trước"}
              onClick={() => (choosingMonth ? setViewYear(y => Math.max(1, y - 1)) : shiftMonth(-1))}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="picker-title-button"
              onClick={() => setChoosingMonth(prev => !prev)}
            >
              <span>
                {choosingMonth ? `Năm ${viewYear}` : monthTitleFormat.format(firstDay)}
              </span>
              <ChevronDown
                size={14}
                aria-hidden="true"
                className={choosingMonth ? "picker-chevron-open" : undefined}
              />
            </button>

            <button
              type="button"
              className="picker-nav"
              aria-label={choosingMonth ? "Năm sau" : "Tháng sau"}
              onClick={() => (choosingMonth ? setViewYear(y => Math.min(9999, y + 1)) : shiftMonth(1))}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          {choosingMonth ? (
            <div className="picker-months">
              {MONTHS.map((label, index) => {
                const m = index + 1;
                const active = m === viewMonth;
                return (
                  <button
                    key={label}
                    type="button"
                    className={`picker-month-cell${active ? " is-selected" : ""}`}
                    aria-pressed={active}
                    onClick={() => {
                      setViewMonth(m);
                      setChoosingMonth(false);
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <div className="picker-weekdays" aria-hidden="true">
                {WEEKDAYS.map(day => (
                  <span key={day}>{day}</span>
                ))}
              </div>
              <div className="picker-grid">
                {Array.from({ length: daysInMonth }, (_, index) => {
                  const day = index + 1;
                  const iso = formatIsoDate(viewYear, viewMonth, day);
                  const isSelected = Boolean(value) && iso === value;
                  const isToday = iso === today;
                  const isDisabled = Boolean(min && iso < min);
                  return (
                    <button
                      key={iso}
                      type="button"
                      disabled={isDisabled}
                      style={index === 0 ? { gridColumnStart: startOffset + 1 } : undefined}
                      className={`picker-day${isSelected ? " is-selected" : ""}${isToday ? " is-today" : ""}`}
                      aria-pressed={isSelected}
                      aria-current={isToday ? "date" : undefined}
                      onClick={() => {
                        onChange(iso);
                        setOpen(false);
                      }}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </>
          )}

          <div className="picker-footer">
            {allowClear && value ? (
              <button
                type="button"
                className="quiet picker-clear-btn"
                onClick={() => {
                  onChange("");
                  setOpen(false);
                  setChoosingMonth(false);
                }}
              >
                Không giới hạn
              </button>
            ) : (
              <button
                type="button"
                className="quiet picker-today-btn"
                disabled={Boolean(min && today < min)}
                onClick={() => {
                  onChange(today);
                  setOpen(false);
                  setChoosingMonth(false);
                }}
              >
                Hôm nay
              </button>
            )}
            <button
              type="button"
              className="quiet picker-close-btn"
              onClick={() => {
                setOpen(false);
                setChoosingMonth(false);
              }}
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function MonthPopoverPicker({
  value,
  today,
  onChange,
}: {
  value: string;
  today: string;
  onChange: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [selectedYear, selectedMonth] = value.split("-").map(Number);
  const [todayYear, todayMonth] = today.slice(0, 7).split("-").map(Number);
  const [viewYear, setViewYear] = useState(selectedYear);
  const popoverId = useId();
  const containerRef = useDismiss(open, () => setOpen(false));

  function toggleOpen() {
    if (!open) setViewYear(selectedYear);
    setOpen(prev => !prev);
  }

  return (
    <div className="picker-anchor" ref={containerRef}>
      <button
        type="button"
        className="secondary month-trigger"
        aria-label="Chọn tháng và năm"
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={toggleOpen}
      >
        <span>{formatDisplayMonth(value)}</span>
        <ChevronDown
          size={15}
          aria-hidden="true"
          className={open ? "picker-chevron-open" : undefined}
        />
      </button>

      {open && (
        <div
          id={popoverId}
          role="dialog"
          aria-label="Chọn tháng và năm"
          className="picker-popover picker-popover-end"
        >
          <div className="picker-header">
            <button
              type="button"
              className="picker-nav"
              aria-label="Năm trước"
              onClick={() => setViewYear(y => Math.max(1, y - 1))}
            >
              <ChevronLeft size={16} aria-hidden="true" />
            </button>

            <span className="picker-year-label">Năm {viewYear}</span>

            <button
              type="button"
              className="picker-nav"
              aria-label="Năm sau"
              onClick={() => setViewYear(y => Math.min(9999, y + 1))}
            >
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="picker-months">
            {MONTHS.map((label, index) => {
              const m = index + 1;
              const isSelected = viewYear === selectedYear && m === selectedMonth;
              const isCurrent = viewYear === todayYear && m === todayMonth;
              return (
                <button
                  key={label}
                  type="button"
                  className={`picker-month-cell${isSelected ? " is-selected" : ""}${isCurrent ? " is-today" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => {
                    onChange(`${String(viewYear).padStart(4, "0")}-${String(m).padStart(2, "0")}`);
                    setOpen(false);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="picker-footer">
            <button
              type="button"
              className="quiet picker-today-btn"
              onClick={() => {
                onChange(today.slice(0, 7));
                setOpen(false);
              }}
            >
              Tháng này
            </button>
            <button
              type="button"
              className="quiet picker-close-btn"
              onClick={() => setOpen(false)}
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
