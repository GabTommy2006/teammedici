import { randomInt } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { createToken, hashToken, isSessionToken, takeAttempt } from "@/lib/security";
import { RequestError } from "@/lib/http";

export async function createPairingCode(profileId: string, createdByUserId: string) {
  const expiresAt = new Date(Date.now() + 5 * 60_000);
  const qrToken = createToken();
  for (let attempt = 0; attempt < 5; attempt++) {
    const shortCode = String(randomInt(100000, 1000000));
    try {
      await prisma.$transaction(async (tx) => {
        await tx.pairingCode.deleteMany({ where: { shortCode, expiresAt: { lte: new Date() } } });
        await tx.pairingCode.create({ data: { profileId, createdByUserId, shortCode, qrTokenHash: hashToken(qrToken), expiresAt } });
      });
      return { shortCode, qrPayload: `teammedici:pair:${qrToken}`, expiresAt };
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error;
    }
  }
  throw new RequestError(503, "Chưa tạo được mã ghép. Vui lòng thử lại.");
}

export async function redeemPairingCode(
  input: { qrToken: string } | { shortCode: string },
  deviceName: string,
  ipKey = "unknown"
) {
  await takeAttempt(`pair-ip:${ipKey}`, 12, 60);
  const selector = "qrToken" in input ? { qrTokenHash: hashToken(input.qrToken) } : { shortCode: input.shortCode };
  const deviceToken = createToken();
  const result = await prisma.$transaction(async (tx) => {
    const now = new Date();
    const claimed = await tx.pairingCode.updateManyAndReturn({
      where: { ...selector, expiresAt: { gt: now }, usedAt: null },
      data: { usedAt: now },
      select: { profileId: true },
    });
    if (!claimed.length) throw new RequestError(401, "Mã không hợp lệ, đã dùng hoặc đã hết hạn.");
    return tx.deviceSession.create({
      data: { profileId: claimed[0].profileId, deviceName, tokenHash: hashToken(deviceToken) },
      select: { profile: { select: { id: true, displayName: true, uiMode: true } } },
    });
  });
  return { deviceToken, profile: result.profile };
}

export async function requireDevice(request: Request) {
  const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!isSessionToken(token)) throw new RequestError(401, "Thiết bị chưa được kết nối.");
  const session = await prisma.deviceSession.findUnique({
    where: { tokenHash: hashToken(token), revokedAt: null },
    select: { id: true, profile: { select: { id: true, familyId: true, displayName: true, uiMode: true } } },
  });
  if (!session) throw new RequestError(401, "Kết nối đã hết hiệu lực. Hãy ghép lại thiết bị.");
  return session;
}
