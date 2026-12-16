import { z } from "zod";
import { confirmFields } from "@/lib/forms";
import { json, readJson, respond } from "@/lib/http";
import { requireDevice } from "@/lib/pairing";
import { prisma } from "@/lib/prisma";
import { confirmDose, localDate, readBoard } from "@/lib/schedule";

const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("confirm"), ...confirmFields }),
  z.object({ action: z.literal("disconnect") }),
]);

async function timezoneFor(familyId: string) {
  return (await prisma.family.findUniqueOrThrow({ where: { id: familyId }, select: { timezone: true } })).timezone;
}

export function GET(request: Request) {
  return respond(async () => {
    const { profile } = await requireDevice(request);
    const timezone = await timezoneFor(profile.familyId);
    const date = localDate(new Date(), timezone);
    const board = await readBoard({ familyId: profile.familyId, profileId: profile.id }, timezone, date);
    return json({ profile: { displayName: profile.displayName, uiMode: profile.uiMode }, board });
  });
}

export function POST(request: Request) {
  return respond(async () => {
    const { id, profile } = await requireDevice(request);
    const form = command.parse(await readJson(request));
    if (form.action === "disconnect") {
      await prisma.deviceSession.update({ where: { id }, data: { revokedAt: new Date() } });
      return json({ ok: true });
    }
    const timezone = await timezoneFor(profile.familyId);
    return json(await confirmDose({ familyId: profile.familyId, profileId: profile.id }, timezone, form, { deviceId: id }));
  });
}
