import { createHash } from "node:crypto";
import { ZodError } from "zod";

export class RequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function clientIpKey(request: Request): string {
  const vercelIp = request.headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  const realIp = request.headers.get("x-real-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim();
  const raw = vercelIp || realIp || forwarded || "unknown";
  return createHash("sha256").update(raw).digest("hex").slice(0, 24);
}

export function assertSameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin) return;
  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    throw new RequestError(403, "Nguồn gửi yêu cầu không hợp lệ.");
  }
  const requestHost = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host).toLowerCase();
  const configuredHost = process.env.NEXT_PUBLIC_APP_URL ? new URL(process.env.NEXT_PUBLIC_APP_URL).host.toLowerCase() : null;
  if (originHost !== requestHost && originHost !== configuredHost) {
    throw new RequestError(403, "Yêu cầu từ nguồn không được phép.");
  }
}

export async function readJson(request: Request): Promise<unknown> {
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    throw new RequestError(415, "Yêu cầu cần có định dạng JSON.");
  }
  try {
    return await request.json();
  } catch {
    throw new RequestError(400, "Dữ liệu gửi lên không hợp lệ.");
  }
}

export async function respond(action: () => Promise<Response>) {
  try {
    return await action();
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    if (error instanceof ZodError) return json({ error: "Kiểm tra lại thông tin đã nhập." }, 400);
    if (!process.env.DATABASE_URL) return json({ error: "Máy chủ chưa kết nối cơ sở dữ liệu." }, 503);
    console.error("TeamMedici request failed", error instanceof Error ? error.name : typeof error);
    return json({ error: "Không thể xử lý yêu cầu. Bạn thử lại nhé." }, 500);
  }
}
