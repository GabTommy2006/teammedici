const DAY_MS = 86_400_000;
const milestones = [3, 7, 14, 30];

type CoursePeriod = {
  start: string;
  end: string | null;
  weekdays: readonly number[];
};

export type StreakDayStatus = "complete" | "missing" | "today" | "planned" | "off";

export function calendarDay(date: string, offset = 0) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
}

function dayOfWeek(date: string) {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

export function isCourseDay(course: CoursePeriod, date: string) {
  return date >= course.start && (!course.end || date <= course.end) &&
    (!course.weekdays.length || course.weekdays.includes(dayOfWeek(date)));
}

function previousCourseDay(course: CoursePeriod, before: string) {
  for (let offset = 1; offset <= 7; offset++) {
    const candidate = calendarDay(before, -offset);
    if (candidate < course.start) return undefined;
    if (isCourseDay(course, candidate)) return candidate;
  }
  return undefined;
}

function scheduledDaysInCourse(course: CoursePeriod) {
  if (!course.end) return Infinity;
  const duration = (Date.parse(course.end) - Date.parse(course.start)) / DAY_MS + 1;
  if (!course.weekdays.length || duration < 1) return Math.max(0, duration);

  let result = Math.floor(duration / 7) * new Set(course.weekdays).size;
  for (let day = 0; day < duration % 7; day++) {
    if (isCourseDay(course, calendarDay(course.start, day))) result++;
  }
  return result;
}

export function summarizeCourse(course: CoursePeriod, today: string, completedDates: readonly string[], month = today.slice(0, 7)) {
  const finished = Boolean(course.end && course.end < today);
  const phase = today < course.start ? "upcoming" : finished ? "finished" : "active";
  const through = course.end && course.end < today ? course.end : today;
  const completed = new Set(completedDates.filter(date => date <= through && isCourseDay(course, date)));
  const runs = new Map<string, number>();
  let best = 0;

  for (const date of [...completed].sort()) {
    const previous = previousCourseDay(course, date);
    const length = (previous ? runs.get(previous) ?? 0 : 0) + 1;
    runs.set(date, length);
    best = Math.max(best, length);
  }

  // Let today's scheduled doses remain pending until the family's local day ends.
  const last = isCourseDay(course, through) && (through < today || completed.has(through))
    ? through : previousCourseDay(course, through);

  const first = `${month}-01`;
  const monthEnd = new Date(`${first}T00:00:00Z`);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
  const days = Array.from({ length: monthEnd.getUTCDate() }, (_, index): { date: string; status: StreakDayStatus } => {
    const date = calendarDay(first, index);
    const status = !isCourseDay(course, date) ? "off" : completed.has(date) ? "complete" :
      date > today ? "planned" : date === today ? "today" : "missing";
    return { date, status };
  });

  const ceiling = finished ? best : scheduledDaysInCourse(course);
  return {
    streak: last ? runs.get(last) ?? 0 : 0,
    best,
    phase,
    start: course.start,
    end: course.end,
    completedDays: completed.size,
    milestones: milestones.filter(days => days <= ceiling).map(days => ({ days, reached: best >= days })),
    days,
  };
}
