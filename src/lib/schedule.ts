import { prisma } from "@/lib/prisma";
import { RequestError } from "@/lib/http";
import { calendarDay, isCourseDay, summarizeCourse } from "@/lib/streak";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const idOf = (scheduleId: string, date: Date, suffix = "") =>
  `${scheduleId}:${date.toISOString()}${suffix ? `:${suffix}` : ""}`;

export function localDate(now: Date, timezone: string) {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, dateStyle: "short" }).format(now);
}

function localClockTime(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const h = parts.find(p => p.type === "hour")?.value ?? "00";
  const m = parts.find(p => p.type === "minute")?.value ?? "00";
  return `${h === "24" ? "00" : h}:${m}`;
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

function coursePeriod(schedule: { startDate: Date; endDate: Date | null; daysOfWeek: number[] }) {
  return {
    start: schedule.startDate.toISOString().slice(0, 10),
    end: schedule.endDate?.toISOString().slice(0, 10) ?? null,
    weekdays: schedule.daysOfWeek,
  };
}

function timing(scheduled: Date, actual: Date): "EARLY" | "LATE" | "ON_TIME" {
  const minutes = Math.floor(actual.getTime() / 60_000) - Math.floor(scheduled.getTime() / 60_000);
  return minutes < 0 ? "EARLY" : minutes > 0 ? "LATE" : "ON_TIME";
}

type Scope = { familyId: string; userId: string; admin: boolean } | { familyId: string; profileId: string };

export type BoardDose = {
  id: string;
  medicationId: string;
  profileId: string;
  profileName: string;
  scheduleId: string;
  scheduleType: "FIXED_TIME" | "INTERVAL";
  intervalHours: number | null;
  name: string;
  dosage: string | null;
  instruction: string | null;
  time: string;
  date: string;
  status: "OVERDUE" | "DUE" | "UPCOMING" | "TAKEN";
  scheduledAt: string;
  minutesOverdue: number | null;
  actualAt: string | null;
  timing: "EARLY" | "LATE" | "ON_TIME" | null;
  recordedByName: string | null;
  nextEligibleAt: string | null;
  canConfirm: boolean;
  canEdit: boolean;
};

function owns(scope: Scope, profile: { id: string; userId: string | null }) {
  return "profileId" in scope ? profile.id === scope.profileId : profile.userId === scope.userId;
}

function mayManage(scope: Scope, profile: { id: string; userId: string | null }) {
  if ("profileId" in scope) return false;
  return profile.userId === scope.userId || (scope.admin && !profile.userId);
}

function mayConfirm(scope: Scope, profile: { id: string; userId: string | null }, privacy: string) {
  return owns(scope, profile) || ("admin" in scope && scope.admin && privacy === "PUBLIC");
}

export async function readBoard(scope: Scope, timezone: string, date: string, now = new Date(), month?: string) {
  const today = localDate(now, timezone);
  const from = occurrenceAt(date, "00:00", timezone);
  const until = occurrenceAt(calendarDay(date, 1), "00:00", timezone);

  const profiles = await prisma.profile.findMany({
    where: { familyId: scope.familyId, ...("profileId" in scope ? { id: scope.profileId } : {}) },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, displayName: true, ageGroup: true, uiMode: true, userId: true,
      medications: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true, name: true, dosage: true, instruction: true, privacy: true, isActive: true,
          schedules: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true, type: true, isActive: true, startDate: true, endDate: true,
              daysOfWeek: true, timesOfDay: true, intervalHours: true, escalationMinutes: true,
              intakeLogs: {
                where: {
                  status: "TAKEN",
                  OR: [
                    { scheduledAt: { gte: from, lt: until } },
                    { scheduledAt: null, takenAt: { gte: from, lt: until } },
                  ],
                },
                orderBy: { takenAt: "asc" },
                select: {
                  id: true, scheduledAt: true, takenAt: true,
                  recordedByUser: { select: { name: true } },
                },
              },
            },
          },
        },
      },
    },
  });

  // Collect active INTERVAL schedule IDs to fetch their latest intake log across midnight
  const intervalScheduleIds: string[] = [];
  for (const profile of profiles) {
    for (const med of profile.medications) {
      if (!med.isActive) continue;
      for (const sched of med.schedules) {
        if (sched.isActive && sched.type === "INTERVAL") intervalScheduleIds.push(sched.id);
      }
    }
  }

  const latestIntervalLogs = new Map<string, { takenAt: Date; recordedByName: string | null }>();
  if (intervalScheduleIds.length) {
    const recentLogs = await prisma.intakeLog.findMany({
      where: { scheduleId: { in: intervalScheduleIds }, status: "TAKEN" },
      orderBy: { takenAt: "desc" },
      select: { scheduleId: true, takenAt: true, recordedByUser: { select: { name: true } } },
    });
    for (const log of recentLogs) {
      if (log.scheduleId && !latestIntervalLogs.has(log.scheduleId)) {
        latestIntervalLogs.set(log.scheduleId, {
          takenAt: log.takenAt,
          recordedByName: log.recordedByUser?.name ?? null,
        });
      }
    }
  }

  const courseSources = new Map<string, { profileId: string; name: string; period: ReturnType<typeof coursePeriod>; times: string[] }>();
  const medications: {
    id: string;
    profileId: string;
    profileName: string;
    name: string;
    dosage: string;
    instruction: string | null;
    privacy: "PUBLIC" | "STATUS_ONLY" | "PRIVATE";
    isActive: boolean;
    scheduleId: string;
    scheduleType: "FIXED_TIME" | "INTERVAL";
    timesOfDay: string[];
    intervalHours: number | null;
    startDate: string;
    endDate: string | null;
    canEdit: boolean;
  }[] = [];

  const doses: BoardDose[] = profiles.flatMap<BoardDose>(profile => profile.medications.flatMap<BoardDose>(medication => {
    const owner = owns(scope, profile);
    if (medication.privacy === "PRIVATE" && !owner) return [];
    const masked = medication.privacy === "STATUS_ONLY" && !owner;
    const name = masked ? "Cữ thuốc cá nhân" : medication.name;
    const canEdit = mayManage(scope, profile);
    const primarySchedule = medication.schedules[0];

    if (primarySchedule && !masked) {
      medications.push({
        id: medication.id,
        profileId: profile.id,
        profileName: profile.displayName,
        name: medication.name,
        dosage: medication.dosage,
        instruction: medication.instruction,
        privacy: medication.privacy,
        isActive: medication.isActive,
        scheduleId: primarySchedule.id,
        scheduleType: primarySchedule.type,
        timesOfDay: primarySchedule.timesOfDay,
        intervalHours: primarySchedule.intervalHours,
        startDate: primarySchedule.startDate.toISOString().slice(0, 10),
        endDate: primarySchedule.endDate?.toISOString().slice(0, 10) ?? null,
        canEdit,
      });
    }

    if (!medication.isActive) return [];

    return medication.schedules.filter(s => s.isActive).flatMap<BoardDose>(schedule => {
      const period = coursePeriod(schedule);

      if (schedule.type === "FIXED_TIME") {
        if (!masked) courseSources.set(schedule.id, { profileId: profile.id, name, period, times: schedule.timesOfDay });
        if (!isCourseDay(period, date)) return [];
        return schedule.timesOfDay.map(time => {
          const at = occurrenceAt(date, time, timezone);
          const log = schedule.intakeLogs.find(entry => entry.scheduledAt?.getTime() === at.getTime());
          const status = log
            ? ("TAKEN" as const)
            : at > now
              ? ("UPCOMING" as const)
              : now.getTime() >= at.getTime() + schedule.escalationMinutes * 60_000
                ? ("OVERDUE" as const)
                : ("DUE" as const);
          return {
            id: idOf(schedule.id, at),
            medicationId: medication.id,
            profileId: profile.id,
            profileName: profile.displayName,
            scheduleId: schedule.id,
            scheduleType: "FIXED_TIME" as const,
            intervalHours: null as number | null,
            name,
            dosage: masked ? null : medication.dosage,
            instruction: masked ? null : medication.instruction,
            time,
            date,
            status,
            scheduledAt: at.toISOString(),
            minutesOverdue: status === "OVERDUE" ? Math.floor((now.getTime() - at.getTime()) / 60_000) : null,
            actualAt: masked ? null : log?.takenAt.toISOString() ?? null,
            timing: masked || !log ? null : timing(at, log.takenAt),
            recordedByName: masked ? null : log?.recordedByUser?.name ?? null,
            nextEligibleAt: null as string | null,
            canConfirm: !log && date <= today && mayConfirm(scope, profile, medication.privacy),
            canEdit,
          };
        });
      }

      // INTERVAL schedule (e.g., fever medicine every 4-6 hours)
      if (!isCourseDay(period, date)) return [];
      const hours = schedule.intervalHours ?? 4;
      const items: BoardDose[] = schedule.intakeLogs.map<BoardDose>(log => ({
        id: idOf(schedule.id, log.takenAt, log.id),
        medicationId: medication.id,
        profileId: profile.id,
        profileName: profile.displayName,
        scheduleId: schedule.id,
        scheduleType: "INTERVAL" as const,
        intervalHours: hours,
        name,
        dosage: masked ? null : medication.dosage,
        instruction: masked ? null : medication.instruction,
        time: localClockTime(log.takenAt, timezone),
        date,
        status: "TAKEN" as const,
        scheduledAt: log.takenAt.toISOString(),
        minutesOverdue: null as number | null,
        actualAt: masked ? null : log.takenAt.toISOString(),
        timing: masked ? null : ("ON_TIME" as const),
        recordedByName: masked ? null : log.recordedByUser?.name ?? null,
        nextEligibleAt: null as string | null,
        canConfirm: false,
        canEdit,
      }));

      // On today's board, also show the next eligible interval dose slot
      if (date === today) {
        const latest = latestIntervalLogs.get(schedule.id);
        const eligibleAt = latest ? new Date(latest.takenAt.getTime() + hours * HOUR_MS) : now;
        const waiting = Boolean(latest && eligibleAt > now);
        items.push({
          id: `${schedule.id}:next`,
          medicationId: medication.id,
          profileId: profile.id,
          profileName: profile.displayName,
          scheduleId: schedule.id,
          scheduleType: "INTERVAL" as const,
          intervalHours: hours,
          name,
          dosage: masked ? null : medication.dosage,
          instruction: masked ? null : medication.instruction,
          time: localClockTime(eligibleAt, timezone),
          date,
          status: waiting ? ("UPCOMING" as const) : ("DUE" as const),
          scheduledAt: eligibleAt.toISOString(),
          minutesOverdue: null as number | null,
          actualAt: null,
          timing: null,
          recordedByName: masked ? null : latest?.recordedByName ?? null,
          nextEligibleAt: waiting ? eligibleAt.toISOString() : null,
          canConfirm: !waiting && mayConfirm(scope, profile, medication.privacy),
          canEdit,
        });
      }

      return items;
    });
  })).sort((a, b) => a.time.localeCompare(b.time));

  const history = courseSources.size ? await prisma.intakeLog.findMany({
    where: {
      scheduleId: { in: [...courseSources.keys()] },
      status: "TAKEN",
      scheduledAt: { lt: occurrenceAt(calendarDay(today, 1), "00:00", timezone) },
    },
    select: { scheduleId: true, scheduledAt: true },
  }) : [];

  const logsByCourse = new Map<string, Map<string, Set<number>>>();
  const formatDay = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, dateStyle: "short" });
  for (const { scheduleId, scheduledAt } of history) {
    if (!scheduleId || !scheduledAt) continue;
    const days = logsByCourse.get(scheduleId) ?? new Map<string, Set<number>>();
    const day = formatDay.format(scheduledAt);
    const timestamps = days.get(day) ?? new Set<number>();
    timestamps.add(scheduledAt.getTime());
    days.set(day, timestamps);
    logsByCourse.set(scheduleId, days);
  }

  const courses = [...courseSources].map(([scheduleId, { profileId, name, period, times }]) => {
    const completedDates = [];
    for (const [day, timestamps] of logsByCourse.get(scheduleId) ?? []) {
      if (times.length && times.every(time => timestamps.has(occurrenceAt(day, time, timezone).getTime()))) {
        completedDates.push(day);
      }
    }
    return { scheduleId, profileId, name, ...summarizeCourse(period, today, completedDates, month) };
  });

  return {
    date,
    today,
    timezone,
    doses,
    courses,
    medications,
    profiles: profiles.map(profile => ({
      id: profile.id,
      displayName: profile.displayName,
      ageGroup: profile.ageGroup,
      uiMode: profile.uiMode,
      linked: Boolean(profile.userId),
      own: owns(scope, profile),
    })),
  };
}

export async function confirmDose(
  scope: Scope,
  timezone: string,
  input: { scheduleId: string; date: string; time?: string; actualAt?: string },
  actor: { userId: string } | { deviceId: string }
) {
  const now = new Date();
  if (input.date > localDate(now, timezone)) {
    throw new RequestError(400, "Chỉ xác nhận các cữ đến hết hôm nay.");
  }

  const schedule = await prisma.schedule.findFirst({
    where: {
      id: input.scheduleId,
      isActive: true,
      medication: {
        isActive: true,
        profile: { familyId: scope.familyId, ...("profileId" in scope ? { id: scope.profileId } : {}) },
      },
    },
    include: { medication: { include: { profile: { select: { id: true, userId: true } } } } },
  });

  if (
    !schedule ||
    !isCourseDay(coursePeriod(schedule), input.date) ||
    !mayConfirm(scope, schedule.medication.profile, schedule.medication.privacy)
  ) {
    throw new RequestError(404, "Không tìm thấy cữ thuốc trong hồ sơ được phép truy cập.");
  }

  const takenAt = input.actualAt ? new Date(input.actualAt) : now;
  if (takenAt.getTime() > now.getTime() || takenAt < new Date(now.getTime() - 366 * DAY_MS)) {
    throw new RequestError(400, "Giờ uống phải là thời điểm đã qua trong vòng một năm.");
  }

  if (schedule.type === "INTERVAL") {
    const hours = schedule.intervalHours ?? 4;
    const latest = await prisma.intakeLog.findFirst({
      where: { scheduleId: schedule.id, status: "TAKEN" },
      orderBy: { takenAt: "desc" },
      select: { takenAt: true },
    });
    if (latest) {
      const nextAllowed = new Date(latest.takenAt.getTime() + hours * HOUR_MS);
      if (takenAt.getTime() < nextAllowed.getTime()) {
        throw new RequestError(
          409,
          `Chưa đủ khoảng cách tối thiểu ${hours} giờ kể từ liều trước. Có thể uống lại từ ${localClockTime(nextAllowed, timezone)}.`
        );
      }
    }
    const log = await prisma.intakeLog.create({
      data: {
        profileId: schedule.medication.profileId,
        medicationId: schedule.medicationId,
        scheduleId: schedule.id,
        scheduledAt: null,
        takenAt,
        recordedByUserId: "userId" in actor ? actor.userId : undefined,
        recordedByDeviceId: "deviceId" in actor ? actor.deviceId : undefined,
      },
    });
    return { actualAt: log.takenAt.toISOString(), timing: "ON_TIME" as const };
  }

  if (!input.time || !schedule.timesOfDay.includes(input.time)) {
    throw new RequestError(404, "Không tìm thấy cữ thuốc trong hồ sơ được phép truy cập.");
  }

  const scheduledAt = occurrenceAt(input.date, input.time, timezone);
  await prisma.intakeLog.createMany({
    skipDuplicates: true,
    data: {
      profileId: schedule.medication.profileId,
      medicationId: schedule.medicationId,
      scheduleId: schedule.id,
      scheduledAt,
      takenAt,
      recordedByUserId: "userId" in actor ? actor.userId : undefined,
      recordedByDeviceId: "deviceId" in actor ? actor.deviceId : undefined,
    },
  });
  const log = await prisma.intakeLog.findUniqueOrThrow({
    where: { scheduleId_scheduledAt: { scheduleId: schedule.id, scheduledAt } },
  });
  return { actualAt: log.takenAt.toISOString(), timing: timing(scheduledAt, log.takenAt) };
}
