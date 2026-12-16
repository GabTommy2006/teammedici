import { prisma } from "@/lib/prisma";
import { RequestError } from "@/lib/http";

const DAY_MS = 86_400_000;
const idOf = (profileId: string, date: Date) => `${profileId}:${date.toISOString()}`;

export function localDate(now: Date, timezone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, dateStyle: "short" }).format(now);
}

export function calendarDay(date: string, offset = 0) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
}

function occurrenceAt(date: string, time: string, timezone: string) {
  const local = Date.parse(`${date}T${time}:00Z`);
  const formatter = new Intl.DateTimeFormat("en", { timeZone: timezone, timeZoneName: "longOffset" });
  function offset(at: number) {
    const name = formatter.formatToParts(at).find(part => part.type === "timeZoneName")?.value;
    const match = name?.match(/^GMT([+-])(\d{2}):(\d{2})$/);
    return match ? (Number(match[2]) * 60 + Number(match[3])) * 60_000 * (match[1] === "-" ? -1 : 1) : 0;
  }
  return new Date(local - offset(local - offset(local)));
}

function dueOn(schedule: { startDate: Date; endDate: Date | null; daysOfWeek: number[] }, date: string) {
  const day = new Date(`${date}T00:00:00Z`);
  return schedule.startDate.toISOString().slice(0, 10) <= date &&
    (!schedule.endDate || schedule.endDate.toISOString().slice(0, 10) >= date) &&
    (!schedule.daysOfWeek.length || schedule.daysOfWeek.includes(day.getUTCDay()));
}

function timing(scheduled: Date, actual: Date): "EARLY" | "LATE" | "ON_TIME" {
  const minutes = Math.floor(actual.getTime() / 60_000) - Math.floor(scheduled.getTime() / 60_000);
  return minutes < 0 ? "EARLY" : minutes > 0 ? "LATE" : "ON_TIME";
}

type Scope = { familyId: string; userId: string; admin: boolean } | { familyId: string; profileId: string };

function owns(scope: Scope, profile: { id: string; userId: string | null }) {
  return "profileId" in scope ? profile.id === scope.profileId : profile.userId === scope.userId;
}

function mayConfirm(scope: Scope, profile: { id: string; userId: string | null }, privacy: string) {
  return owns(scope, profile) || ("admin" in scope && scope.admin && privacy === "PUBLIC");
}

export async function readBoard(scope: Scope, timezone: string, date: string, now = new Date()) {
  const today = localDate(now, timezone);
  const from = occurrenceAt(date, "00:00", timezone);
  const until = occurrenceAt(calendarDay(date, 1), "00:00", timezone);
  const profiles = await prisma.profile.findMany({
    where: { familyId: scope.familyId, ...("profileId" in scope ? { id: scope.profileId } : {}) },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, displayName: true, ageGroup: true, uiMode: true, userId: true,
      medications: {
        where: { isActive: true },
        select: {
          id: true, name: true, dosage: true, instruction: true, privacy: true,
          schedules: {
            where: { isActive: true, type: "FIXED_TIME" },
            select: {
              id: true, startDate: true, endDate: true, daysOfWeek: true, timesOfDay: true, escalationMinutes: true,
              intakeLogs: { where: { scheduledAt: { gte: from, lt: until }, status: "TAKEN" }, select: { scheduledAt: true, takenAt: true } },
            },
          },
        },
      },
    },
  });

  const courses: { profileId: string; scheduleId: string; name: string; streak: number }[] = [];
  const doses = profiles.flatMap(profile => profile.medications.flatMap(medication => {
    const owner = owns(scope, profile);
    if (medication.privacy === "PRIVATE" && !owner) return [];
    const masked = medication.privacy === "STATUS_ONLY" && !owner;
    const name = masked ? "Cữ thuốc cá nhân" : medication.name;
    if (!masked) for (const schedule of medication.schedules) {
      courses.push({ profileId: profile.id, scheduleId: schedule.id, name, streak: 0 });
    }
    return medication.schedules.flatMap(schedule => {
      if (!dueOn(schedule, date)) return [];
      return schedule.timesOfDay.map(time => {
        const at = occurrenceAt(date, time, timezone);
        const log = schedule.intakeLogs.find(entry => entry.scheduledAt?.getTime() === at.getTime());
        const status = log ? "TAKEN" : at > now ? "UPCOMING" : now.getTime() >= at.getTime() + schedule.escalationMinutes * 60_000 ? "OVERDUE" : "DUE";
        return {
          id: idOf(schedule.id, at), profileId: profile.id, profileName: profile.displayName,
          scheduleId: schedule.id, name, dosage: masked ? null : medication.dosage,
          instruction: masked ? null : medication.instruction, time, date, status,
          actualAt: masked ? null : log?.takenAt.toISOString() ?? null,
          timing: masked || !log ? null : timing(at, log.takenAt),
          canConfirm: !log && date <= today && mayConfirm(scope, profile, medication.privacy),
        };
      });
    });
  })).sort((a, b) => a.time.localeCompare(b.time));

  if (courses.length) {
    const history = await prisma.intakeLog.findMany({
      where: { scheduleId: { in: courses.map(course => course.scheduleId) }, status: "TAKEN", scheduledAt: { lt: occurrenceAt(calendarDay(today, 1), "00:00", timezone) } },
      select: { scheduleId: true, scheduledAt: true },
    });
    const confirmed = new Set(history.flatMap(log => log.scheduleId && log.scheduledAt ? [idOf(log.scheduleId, log.scheduledAt)] : []));
    for (const profile of profiles) for (const medication of profile.medications) for (const schedule of medication.schedules) {
      const course = courses.find(item => item.scheduleId === schedule.id);
      if (!course) continue;
      const start = schedule.startDate.toISOString().slice(0, 10);
      const end = schedule.endDate?.toISOString().slice(0, 10);
      let cursor = end && end < today ? end : today;
      while (cursor >= start) {
        if (dueOn(schedule, cursor)) {
          const complete = schedule.timesOfDay.length > 0 && schedule.timesOfDay.every(time => confirmed.has(idOf(schedule.id, occurrenceAt(cursor, time, timezone))));
          if (complete) course.streak++;
          else if (cursor !== today) break;
        }
        cursor = calendarDay(cursor, -1);
      }
    }
  }

  return {
    date, today, timezone, doses, courses,
    profiles: profiles.map(profile => ({ id: profile.id, displayName: profile.displayName, ageGroup: profile.ageGroup, uiMode: profile.uiMode, linked: Boolean(profile.userId), own: owns(scope, profile) })),
  };
}

export async function confirmDose(scope: Scope, timezone: string, input: { scheduleId: string; date: string; time: string; actualAt?: string }, actor: { userId: string } | { deviceId: string }) {
  const now = new Date();
  if (input.date > localDate(now, timezone)) throw new RequestError(400, "Chỉ xác nhận các cữ đến hết hôm nay.");
  const schedule = await prisma.schedule.findFirst({
    where: { id: input.scheduleId, isActive: true, type: "FIXED_TIME", medication: { isActive: true, profile: { familyId: scope.familyId, ...("profileId" in scope ? { id: scope.profileId } : {}) } } },
    include: { medication: { include: { profile: { select: { id: true, userId: true } } } } },
  });
  if (!schedule || !dueOn(schedule, input.date) || !schedule.timesOfDay.includes(input.time) ||
    !mayConfirm(scope, schedule.medication.profile, schedule.medication.privacy)) {
    throw new RequestError(404, "Không tìm thấy cữ thuốc trong hồ sơ được phép truy cập.");
  }
  const scheduledAt = occurrenceAt(input.date, input.time, timezone);
  const takenAt = input.actualAt ? new Date(input.actualAt) : now;
  if (takenAt.getTime() > now.getTime() || takenAt < new Date(now.getTime() - 366 * DAY_MS)) {
    throw new RequestError(400, "Giờ uống phải là thời điểm đã qua trong vòng một năm.");
  }
  await prisma.intakeLog.createMany({
    skipDuplicates: true,
    data: {
      profileId: schedule.medication.profileId, medicationId: schedule.medicationId, scheduleId: schedule.id,
      scheduledAt, takenAt, recordedByUserId: "userId" in actor ? actor.userId : undefined,
      recordedByDeviceId: "deviceId" in actor ? actor.deviceId : undefined,
    },
  });
  const log = await prisma.intakeLog.findUniqueOrThrow({
    where: { scheduleId_scheduledAt: { scheduleId: schedule.id, scheduledAt } },
  });
  return { actualAt: log.takenAt.toISOString(), timing: timing(scheduledAt, log.takenAt) };
}
