import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { endAccountSession, startAccountSession } from "@/lib/accounts";
import { json, readJson, RequestError, respond } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { hashPassword, hashToken, takeAttempt, verifyPassword } from "@/lib/security";

const email = z.email().max(254).transform(value => value.toLowerCase());
const password = z.string().min(1).max(128);
const credentials = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login"), email, password }),
  z.object({ action: z.literal("register"), email, password: password.min(12), name: z.string().trim().min(1).max(80), accessKey: z.string().max(128) }),
  z.object({ action: z.literal("logout") }),
]);

export function POST(request: Request) {
  return respond(async () => {
    const input = credentials.parse(await readJson(request));
    if (input.action === "logout") {
      await endAccountSession();
      return json({ ok: true });
    }

    await takeAttempt("account-auth", 120, 60);
    await takeAttempt(`account:${hashToken(input.email)}`, 10, 600);
    if (input.action === "login") {
      const user = await prisma.user.findUnique({ where: { email: input.email } });
      const valid = await verifyPassword(input.password, user?.passwordHash);
      if (!user || !valid) throw new RequestError(401, "Email hoặc mật khẩu chưa đúng.");
      await startAccountSession(user.id);
      return json({ ok: true });
    }

    const registrationKey = process.env.TEAMMEDICI_REGISTRATION_KEY;
    if (!registrationKey || !timingSafeEqual(Buffer.from(hashToken(registrationKey)), Buffer.from(hashToken(input.accessKey)))) {
      throw new RequestError(403, "Mã mở đăng ký không hợp lệ.");
    }
    try {
      const user = await prisma.user.create({
        data: { email: input.email, name: input.name, passwordHash: await hashPassword(input.password) },
      });
      await startAccountSession(user.id);
    } catch (error) {
      if (error && typeof error === "object" && "code" in error && error.code === "P2002") {
        throw new RequestError(409, "Email này đã có tài khoản. Bạn có thể đăng nhập.");
      }
      throw error;
    }
    return json({ ok: true }, 201);
  });
}
