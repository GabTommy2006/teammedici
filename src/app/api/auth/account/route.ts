import { z } from "zod";
import { endAccountSession, startAccountSession } from "@/lib/accounts";
import { issueVerificationCode, verifyEmailCode } from "@/lib/email";
import { assertSameOrigin, clientIpKey, json, readJson, RequestError, respond } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { hashPassword, hashToken, takeAttempt, verifyPassword } from "@/lib/security";
import { verifyTurnstile } from "@/lib/turnstile";

const email = z.email().max(254).transform(value => value.toLowerCase());
const password = z.string().min(1).max(128);
const turnstileToken = z.string().max(4096).optional();
const strongPassword = z
  .string()
  .min(12, "Mật khẩu cần ít nhất 12 ký tự.")
  .max(128)
  .refine(
    value => /[A-Z]/.test(value) && /[a-z]/.test(value) && /\d/.test(value),
    "Mật khẩu cần có ít nhất 1 chữ hoa, 1 chữ thường và 1 chữ số."
  );

const credentials = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login"), email, password, turnstileToken }),
  z.object({
    action: z.literal("register"),
    email,
    password: strongPassword,
    name: z.string().trim().min(1).max(80),
    turnstileToken,
  }),
  z.object({ action: z.literal("verify-email"), email, code: z.string().trim().min(6).max(10) }),
  z.object({ action: z.literal("resend-code"), email }),
  z.object({ action: z.literal("logout") }),
]);

export function POST(request: Request) {
  return respond(async () => {
    assertSameOrigin(request);
    const input = credentials.parse(await readJson(request));
    if (input.action === "logout") {
      await endAccountSession();
      return json({ ok: true });
    }

    const ipKey = clientIpKey(request);
    await takeAttempt(`auth-ip:${ipKey}`, 25, 60);
    await takeAttempt(`account:${hashToken(input.email)}`, 10, 600);

    if (input.action === "verify-email") {
      await verifyEmailCode(input.email, input.code);
      const user = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
      if (!user) throw new RequestError(404, "Không tìm thấy tài khoản.");
      await prisma.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date() },
      });
      await startAccountSession(user.id);
      return json({ ok: true });
    }

    if (input.action === "resend-code") {
      await takeAttempt(`otp-resend:${hashToken(input.email)}`, 5, 600);
      const user = await prisma.user.findUnique({
        where: { email: input.email },
        select: { id: true, name: true, emailVerifiedAt: true },
      });
      if (!user) throw new RequestError(404, "Không tìm thấy tài khoản chờ xác minh.");
      if (user.emailVerifiedAt) {
        return json({ ok: true, alreadyVerified: true });
      }
      const { delivery } = await issueVerificationCode(input.email, user.name);
      return json({ ok: true, delivery });
    }

    await verifyTurnstile(input.turnstileToken, request);

    if (input.action === "login") {
      const user = await prisma.user.findUnique({ where: { email: input.email } });
      const valid = await verifyPassword(input.password, user?.passwordHash);
      if (!user || !valid) throw new RequestError(401, "Email hoặc mật khẩu chưa đúng.");
      if (!user.emailVerifiedAt) {
        const { delivery } = await issueVerificationCode(user.email, user.name);
        return json({ ok: true, requiresVerification: true, email: user.email, delivery });
      }
      await startAccountSession(user.id);
      return json({ ok: true });
    }

    // Register flow: create unverified user (or refresh an abandoned unverified signup) & send 6-digit OTP
    const existing = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true, emailVerifiedAt: true },
    });
    if (existing?.emailVerifiedAt) {
      throw new RequestError(409, "Email này đã có tài khoản. Bạn có thể đăng nhập.");
    }

    const passwordHash = await hashPassword(input.password);
    if (existing) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { name: input.name, passwordHash },
      });
    } else {
      await prisma.user.create({
        data: { email: input.email, name: input.name, passwordHash, emailVerifiedAt: null },
      });
    }

    const { delivery } = await issueVerificationCode(input.email, input.name);
    return json({ ok: true, requiresVerification: true, email: input.email, delivery }, 201);
  });
}
