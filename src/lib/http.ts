import { ZodError } from "zod";

export class RequestError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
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
