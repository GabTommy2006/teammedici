import { z } from "zod";
import { requireAccount } from "@/lib/accounts";
import { confirmFields, clockTime, textField } from "@/lib/forms";
import { json, readJson, RequestError, respond } from "@/lib/http";
import { createPairingCode } from "@/lib/pairing";
import { prisma } from "@/lib/prisma";
import { confirmDose, localDate, readBoard } from "@/lib/schedule";
import { createToken, takeAttempt } from "@/lib/security";

const familyId = textField(100);
const profileId = textField(100);
const profileFields = {
  familyId,
  displayName: textField(80),
  ageGroup: z.enum(["CHILD", "ADULT", "SENIOR"]),
  uiMode: z.enum(["STANDARD", "SIMPLE"]),
};
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create-family"), name: textField(80) }),
  z.object({ action: z.literal("join-family"), inviteCode: z.string().trim().toUpperCase().regex(/^[A-F0-9]{12}$/) }),
  z.object({ action: z.literal("profile"), ...profileFields }),
  z.object({ action: z.literal("edit-profile"), profileId, ...profileFields }),
  z.object({ action: z.literal("delete-profile"), familyId, profileId, confirmName: z.string().min(1).max(80) }),
  z.object({ action: z.literal("medication"), familyId, profileId, name: textField(120), dosage: textField(80), instruction: z.string().trim().max(500),
    privacy: z.enum(["PUBLIC", "STATUS_ONLY", "PRIVATE"]), times: z.array(clockTime).min(1).max(12), startDate: z.iso.date(), endDate: z.iso.date().optional() }),
  z.object({ action: z.literal("pair"), familyId, profileId }),
  z.object({ action: z.literal("revoke"), familyId, sessionId: textField(100) }),
  z.object({ action: z.literal("confirm"), familyId, ...confirmFields }),
]);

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
    const [board, devices] = await Promise.all([
      readBoard({ familyId: selected, userId: user.id, admin }, member.family.timezone, date),
      admin ? prisma.deviceSession.findMany({
        where: { profile: { familyId: selected }, revokedAt: null }, orderBy: { createdAt: "desc" },
        select: { id: true, deviceName: true, profileId: true },
      }) : [],
    ]);
    return json({ user, families, board, familyId: selected, inviteCode: admin ? member.family.inviteCode : null, devices });
  });
}

export function POST(request: Request) {
  return respond(async () => {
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

    if (!admin && form.action !== "medication") throw new RequestError(403, "Thao tác này dành cho quản trị viên.");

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
    if (form.action === "revoke") {
      await prisma.deviceSession.updateMany({
        where: { id: form.sessionId, profile: { familyId: form.familyId }, revokedAt: null }, data: { revokedAt: new Date() },
      });
      return json({ ok: true });
    }

    const profile = await prisma.profile.findFirst({
      where: { id: form.profileId, familyId: form.familyId }, select: { id: true, userId: true },
    });
    if (!profile) throw new RequestError(404, "Không tìm thấy hồ sơ.");
    if (form.action === "pair") {
      if (profile.userId) throw new RequestError(400, "Hồ sơ này đã liên kết với tài khoản riêng.");
      await takeAttempt(`pair-create:${user.id}`, 20, 600);
      return json(await createPairingCode(profile.id, user.id), 201);
    }
    if (profile.userId !== user.id && (!admin || profile.userId)) {
      throw new RequestError(403, "Bạn chỉ có thể thêm thuốc cho mình hoặc hồ sơ do nhóm quản lý.");
    }
    if (form.endDate && form.endDate < form.startDate) throw new RequestError(400, "Ngày kết thúc phải từ ngày bắt đầu trở đi.");
    const medication = await prisma.medication.create({ data: {
      profileId: profile.id, name: form.name, dosage: form.dosage, instruction: form.instruction || null, privacy: form.privacy,
      schedules: { create: { timesOfDay: [...new Set(form.times)].sort(), startDate: new Date(form.startDate), endDate: form.endDate ? new Date(form.endDate) : null } },
    }, select: { id: true } });
    return json({ medicationId: medication.id }, 201);
  });
}
