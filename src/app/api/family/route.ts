import { z } from "zod";
import { requireAccount } from "@/lib/accounts";
import { confirmFields, clockTime, textField } from "@/lib/forms";
import { assertSameOrigin, json, readJson, RequestError, respond } from "@/lib/http";
import { createPairingCode } from "@/lib/pairing";
import { prisma } from "@/lib/prisma";
import { confirmDose, localDate, readBoard } from "@/lib/schedule";
import { createToken, takeAttempt } from "@/lib/security";

const familyId = textField(100);
const profileId = textField(100);
const medicationId = textField(100);
const profileFields = {
  familyId,
  displayName: textField(80),
  ageGroup: z.enum(["CHILD", "ADULT", "SENIOR"]),
  uiMode: z.enum(["STANDARD", "SIMPLE"]),
};
const medicationFields = {
  name: textField(120),
  dosage: textField(80),
  instruction: z.string().trim().max(500),
  privacy: z.enum(["PUBLIC", "STATUS_ONLY", "PRIVATE"]),
  scheduleType: z.enum(["FIXED_TIME", "INTERVAL"]).default("FIXED_TIME"),
  times: z.array(clockTime).max(12).default([]),
  intervalHours: z.number().min(0.5).max(48).optional(),
  startDate: z.iso.date(),
  endDate: z.iso.date().optional(),
};

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create-family"), name: textField(80) }),
  z.object({ action: z.literal("join-family"), inviteCode: z.string().trim().toUpperCase().regex(/^[A-F0-9]{12}$/) }),
  z.object({ action: z.literal("profile"), ...profileFields }),
  z.object({ action: z.literal("edit-profile"), profileId, ...profileFields }),
  z.object({ action: z.literal("delete-profile"), familyId, profileId, confirmName: z.string().min(1).max(80) }),
  z.object({ action: z.literal("medication"), familyId, profileId, ...medicationFields }),
  z.object({ action: z.literal("edit-medication"), familyId, medicationId, ...medicationFields }),
  z.object({ action: z.literal("toggle-medication"), familyId, medicationId, isActive: z.boolean() }),
  z.object({ action: z.literal("delete-medication"), familyId, medicationId }),
  z.object({ action: z.literal("pair"), familyId, profileId }),
  z.object({ action: z.literal("rotate-invite"), familyId }),
  z.object({ action: z.literal("revoke"), familyId, sessionId: textField(100) }),
  z.object({ action: z.literal("confirm"), familyId, ...confirmFields }),
]);

function validateScheduleInput(form: {
  scheduleType: "FIXED_TIME" | "INTERVAL";
  times: string[];
  intervalHours?: number;
  startDate: string;
  endDate?: string;
}) {
  if (form.endDate && form.endDate < form.startDate) {
    throw new RequestError(400, "Ngày kết thúc phải từ ngày bắt đầu trở đi.");
  }
  if (form.scheduleType === "FIXED_TIME") {
    const uniqueTimes = [...new Set(form.times)].sort();
    if (!uniqueTimes.length) {
      throw new RequestError(400, "Nhập ít nhất một giờ uống hằng ngày (VD: 08:00).");
    }
    return { type: "FIXED_TIME" as const, timesOfDay: uniqueTimes, intervalHours: null };
  }
  if (!form.intervalHours || form.intervalHours < 0.5) {
    throw new RequestError(400, "Khoảng cách giữa các liều phải từ 0.5 đến 48 giờ.");
  }
  return { type: "INTERVAL" as const, timesOfDay: [] as string[], intervalHours: form.intervalHours };
}

async function membership(userId: string, id: string) {
  const member = await prisma.familyMember.findUnique({
    where: { familyId_userId: { familyId: id, userId } },
    select: { role: true, family: { select: { timezone: true, inviteCode: true } } },
  });
  if (!member) throw new RequestError(404, "Không tìm thấy nhóm gia đình.");
  return member;
}

export function GET(request: Request) {
  return respond(async () => {
    const user = await requireAccount();
    const params = new URL(request.url).searchParams;
    const id = params.get("family");
    const families = await prisma.familyMember.findMany({
      where: { userId: user.id }, orderBy: { joinedAt: "asc" },
      select: { role: true, family: { select: { id: true, name: true, timezone: true } } },
    });
    const selected = id ?? families[0]?.family.id;
    if (!selected) return json({ user, families, board: null });
    const member = await membership(user.id, selected);
    const admin = member.role === "ADMIN";
    const today = localDate(new Date(), member.family.timezone);
    const date = z.iso.date().parse(params.get("date") ?? today);
    const requestedMonth = params.get("month");
    const month = requestedMonth === null ? undefined : z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(requestedMonth);
    const [board, devices] = await Promise.all([
      readBoard({ familyId: selected, userId: user.id, admin }, member.family.timezone, date, new Date(), month),
      prisma.deviceSession.findMany({
        where: {
          profile: { familyId: selected, ...(admin ? {} : { userId: user.id }) },
          revokedAt: null,
        },
        orderBy: { createdAt: "desc" },
        select: { id: true, deviceName: true, profileId: true },
      }),
    ]);
    return json({ user, families, board, familyId: selected, inviteCode: admin ? member.family.inviteCode : null, devices });
  });
}

export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    const user = await requireAccount();
    const form = input.parse(await readJson(request));
    if (form.action === "create-family") {
      const family = await prisma.family.create({ data: {
        name: form.name, inviteCode: createToken().slice(0, 12).toUpperCase(),
        members: { create: { userId: user.id, role: "ADMIN" } },
        profiles: { create: { displayName: user.name, userId: user.id } },
      }, select: { id: true } });
      return json({ familyId: family.id }, 201);
    }
    if (form.action === "join-family") {
      await takeAttempt(`family-join:${user.id}`, 12, 600);
      const family = await prisma.family.findUnique({ where: { inviteCode: form.inviteCode }, select: { id: true } });
      if (!family) throw new RequestError(404, "Mã mời gia đình không hợp lệ.");
      await prisma.$transaction(async tx => {
        const joined = await tx.familyMember.createMany({ data: [{ familyId: family.id, userId: user.id }], skipDuplicates: true });
        if (joined.count) await tx.profile.create({ data: { familyId: family.id, userId: user.id, displayName: user.name } });
      });
      return json({ familyId: family.id });
    }

    const member = await membership(user.id, form.familyId);
    const admin = member.role === "ADMIN";
    const scope = { familyId: form.familyId, userId: user.id, admin };
    if (form.action === "confirm") return json(await confirmDose(scope, member.family.timezone, form, { userId: user.id }));

    if (form.action === "edit-profile") {
      const edited = await prisma.profile.updateMany({
        where: {
          id: form.profileId,
          familyId: form.familyId,
          OR: admin ? [{ userId: user.id }, { userId: null }] : [{ userId: user.id }],
        },
        data: { displayName: form.displayName, ageGroup: form.ageGroup, uiMode: form.uiMode },
      });
      if (!edited.count) throw new RequestError(404, "Không tìm thấy hồ sơ bạn được phép chỉnh sửa.");
      return json({ ok: true });
    }

    if (form.action === "edit-medication" || form.action === "toggle-medication" || form.action === "delete-medication") {
      const existing = await prisma.medication.findFirst({
        where: { id: form.medicationId, profile: { familyId: form.familyId } },
        include: {
          profile: { select: { userId: true } },
          schedules: { orderBy: { createdAt: "asc" }, take: 1, select: { id: true } },
        },
      });
      if (!existing) throw new RequestError(404, "Không tìm thấy đơn thuốc.");
      if (existing.profile.userId !== user.id && (!admin || existing.profile.userId)) {
        throw new RequestError(403, "Bạn chỉ có thể quản lý thuốc của mình hoặc hồ sơ do nhóm quản lý.");
      }

      if (form.action === "delete-medication") {
        await prisma.medication.delete({ where: { id: existing.id } });
        return json({ ok: true });
      }

      if (form.action === "toggle-medication") {
        await prisma.$transaction([
          prisma.medication.update({ where: { id: existing.id }, data: { isActive: form.isActive } }),
          prisma.schedule.updateMany({ where: { medicationId: existing.id }, data: { isActive: form.isActive } }),
        ]);
        return json({ ok: true });
      }

      const sched = validateScheduleInput(form);
      await prisma.$transaction(async tx => {
        await tx.medication.update({
          where: { id: existing.id },
          data: {
            name: form.name,
            dosage: form.dosage,
            instruction: form.instruction || null,
            privacy: form.privacy,
          },
        });
        if (existing.schedules[0]) {
          await tx.schedule.update({
            where: { id: existing.schedules[0].id },
            data: {
              type: sched.type,
              timesOfDay: sched.timesOfDay,
              intervalHours: sched.intervalHours,
              startDate: new Date(form.startDate),
              endDate: form.endDate ? new Date(form.endDate) : null,
            },
          });
        }
      });
      return json({ ok: true });
    }

    if (!admin && form.action !== "medication" && form.action !== "pair" && form.action !== "revoke") {
      throw new RequestError(403, "Thao tác này dành cho quản trị viên.");
    }

    if (form.action === "delete-profile") {
      const removed = await prisma.profile.deleteMany({
        where: { id: form.profileId, familyId: form.familyId, userId: null, displayName: form.confirmName },
      });
      if (!removed.count) throw new RequestError(409, "Hồ sơ đã thay đổi hoặc tên xác nhận chưa đúng. Hãy đóng hộp thoại, làm mới và thử lại.");
      return json({ ok: true });
    }

    if (form.action === "profile") {
      const profile = await prisma.profile.create({ data: { familyId: form.familyId, displayName: form.displayName, ageGroup: form.ageGroup, uiMode: form.uiMode } });
      return json({ profileId: profile.id }, 201);
    }
    if (form.action === "rotate-invite") {
      await takeAttempt(`rotate-invite:${user.id}`, 10, 600);
      const inviteCode = createToken().slice(0, 12).toUpperCase();
      await prisma.family.update({ where: { id: form.familyId }, data: { inviteCode } });
      return json({ inviteCode });
    }
    if (form.action === "revoke") {
      await prisma.deviceSession.updateMany({
        where: {
          id: form.sessionId,
          profile: { familyId: form.familyId, ...(admin ? {} : { userId: user.id }) },
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      return json({ ok: true });
    }

    const profile = await prisma.profile.findFirst({
      where: { id: form.profileId, familyId: form.familyId }, select: { id: true, userId: true },
    });
    if (!profile) throw new RequestError(404, "Không tìm thấy hồ sơ.");
    if (form.action === "pair") {
      if (!admin && profile.userId !== user.id) {
        throw new RequestError(403, "Bạn chỉ có thể tạo mã QR ghép ứng dụng cho hồ sơ của mình.");
      }
      await takeAttempt(`pair-create:${user.id}`, 20, 600);
      return json(await createPairingCode(profile.id, user.id), 201);
    }
    if (profile.userId !== user.id && (!admin || profile.userId)) {
      throw new RequestError(403, "Bạn chỉ có thể thêm thuốc cho mình hoặc hồ sơ do nhóm quản lý.");
    }
    const sched = validateScheduleInput(form);
    const medication = await prisma.medication.create({
      data: {
        profileId: profile.id,
        name: form.name,
        dosage: form.dosage,
        instruction: form.instruction || null,
        privacy: form.privacy,
        schedules: {
          create: {
            type: sched.type,
            timesOfDay: sched.timesOfDay,
            intervalHours: sched.intervalHours,
            startDate: new Date(form.startDate),
            endDate: form.endDate ? new Date(form.endDate) : null,
          },
        },
      },
      select: { id: true },
    });
    return json({ medicationId: medication.id }, 201);
  });
}
