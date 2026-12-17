import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";
import { createToken, hashToken, isSessionToken } from "@/lib/security";
import { RequestError } from "@/lib/http";

const COOKIE_NAME = "teammedici_session";
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export async function startAccountSession(userId: string) {
  const token = createToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_LIFETIME_MS);
  await prisma.$transaction([
    prisma.accountSession.deleteMany({ where: { userId, expiresAt: { lte: now } } }),
    prisma.accountSession.create({ data: { tokenHash: hashToken(token), userId, expiresAt } }),
  ]);
  (await cookies()).set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export async function requireAccount() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!isSessionToken(token)) throw new RequestError(401, "Bạn cần đăng nhập.");
  const session = await prisma.accountSession.findUnique({
    where: { tokenHash: hashToken(token), expiresAt: { gt: new Date() } },
    select: { user: { select: { id: true, name: true } } },
  });
  if (!session) throw new RequestError(401, "Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.");
  return session.user;
}

export async function endAccountSession() {
  const store = await cookies();
  const token = store.get(COOKIE_NAME)?.value;
  if (isSessionToken(token)) await prisma.accountSession.deleteMany({ where: { tokenHash: hashToken(token) } });
  store.delete(COOKIE_NAME);
}
