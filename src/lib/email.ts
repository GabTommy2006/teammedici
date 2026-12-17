import { randomInt, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { hashToken } from "@/lib/security";
import { RequestError } from "@/lib/http";

const OTP_TTL_MS = 10 * 60_000; // 10 minutes
const MAX_OTP_ATTEMPTS = 5;

function safeEqualHex(a: string, b: string) {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

export async function issueVerificationCode(email: string, name: string) {
  const normalized = email.trim().toLowerCase();
  const code = String(randomInt(100000, 1000000));
  const codeHash = hashToken(`${normalized}:${code}`);
  const expiresAt = new Date(Date.now() + OTP_TTL_MS);

  await prisma.emailVerificationCode.upsert({
    where: { email: normalized },
    create: { email: normalized, codeHash, expiresAt, attempts: 0 },
    update: { codeHash, expiresAt, attempts: 0, createdAt: new Date() },
  });

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.log(
      `\n[Team Medici · Mã xác minh Email (Dev)]\n  Email: ${normalized}\n  Mã 6 số: ${code} (hết hạn sau 10 phút)\n`
    );
    return { delivery: "console" as const };
  }

  const from = process.env.RESEND_FROM_EMAIL?.trim() || "Team Medici <onboarding@resend.dev>";
  const formattedCode = `${code.slice(0, 3)} ${code.slice(3)}`;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [normalized],
      subject: `${formattedCode} là mã xác minh Team Medici của bạn`,
      html: `
        <div style="font-family:system-ui,-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0d2620;background:#f2f9f6;border-radius:16px">
          <h2 style="margin:0 0 8px;color:#063b2f">Xác minh email Team Medici</h2>
          <p style="margin:0 0 18px;color:#46665c;line-height:1.5">Xin chào <strong>${name.replace(/[<>&"]/g, "")}</strong>, hãy nhập mã 6 chữ số bên dưới để hoàn tất đăng ký tài khoản gia đình:</p>
          <div style="padding:16px 20px;border-radius:12px;background:#ffffff;border:1px solid #d0e4dc;text-align:center;font-size:32px;font-weight:700;letter-spacing:0.18em;color:#0a8767">${formattedCode}</div>
          <p style="margin:16px 0 0;font-size:13px;color:#46665c">Mã có hiệu lực trong <strong>10 phút</strong>. Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email này.</p>
        </div>
      `,
    }),
  });

  if (!res.ok) {
    console.error("Resend email failed", res.status);
    throw new RequestError(502, "Chưa gửi được email xác minh. Bạn thử lại sau ít phút nhé.");
  }

  return { delivery: "email" as const };
}

export async function verifyEmailCode(email: string, rawCode: string) {
  const normalized = email.trim().toLowerCase();
  const code = rawCode.replace(/\D/g, "");
  if (code.length !== 6) {
    throw new RequestError(400, "Mã xác minh gồm đúng 6 chữ số.");
  }

  const record = await prisma.emailVerificationCode.findUnique({ where: { email: normalized } });
  const now = new Date();
  if (!record || record.expiresAt <= now) {
    throw new RequestError(400, "Mã xác minh không tồn tại hoặc đã hết hạn. Hãy bấm gửi lại mã mới.");
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    await prisma.emailVerificationCode.delete({ where: { email: normalized } }).catch(() => {});
    throw new RequestError(429, "Bạn đã nhập sai mã quá nhiều lần. Hãy yêu cầu mã mới.");
  }

  const expectedHash = hashToken(`${normalized}:${code}`);
  if (!safeEqualHex(record.codeHash, expectedHash)) {
    const nextAttempts = record.attempts + 1;
    if (nextAttempts >= MAX_OTP_ATTEMPTS) {
      await prisma.emailVerificationCode.delete({ where: { email: normalized } }).catch(() => {});
    } else {
      await prisma.emailVerificationCode.update({
        where: { email: normalized },
        data: { attempts: nextAttempts },
      });
    }
    throw new RequestError(400, "Mã xác minh chưa đúng. Vui lòng kiểm tra lại.");
  }

  await prisma.emailVerificationCode.delete({ where: { email: normalized } });
}
