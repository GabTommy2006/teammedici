import { RequestError } from "@/lib/http";

export async function verifyTurnstile(token: string | undefined, request: Request) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return; // Automatically skipped in local dev when Turnstile is not configured

  if (!token || !token.trim()) {
    throw new RequestError(400, "Vui lòng hoàn tất xác minh chống bot.");
  }

  const remoteIp =
    request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim();

  const body = new URLSearchParams({
    secret,
    response: token.trim(),
    ...(remoteIp ? { remoteip: remoteIp } : {}),
  });

  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    throw new RequestError(502, "Chưa thể kiểm tra xác minh chống bot. Vui lòng thử lại.");
  }

  const data = (await res.json()) as { success?: boolean };
  if (!data.success) {
    throw new RequestError(400, "Xác minh chống bot không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.");
  }
}
