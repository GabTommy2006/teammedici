const server = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export type Dose = {
  id: string;
  date: string;
  time: string;
  scheduleId: string;
  scheduleType?: "FIXED_TIME" | "INTERVAL";
  intervalHours?: number | null;
  name: string;
  dosage: string | null;
  instruction: string | null;
  status: "OVERDUE" | "DUE" | "UPCOMING" | "TAKEN";
  scheduledAt?: string;
  minutesOverdue?: number | null;
  actualAt: string | null;
  timing: "EARLY" | "LATE" | "ON_TIME" | null;
  recordedByName?: string | null;
  nextEligibleAt?: string | null;
  canConfirm?: boolean;
};

export type CourseSummary = {
  scheduleId: string;
  name: string;
  streak: number;
  bestStreak?: number;
};

export type DeviceView = {
  profile: { displayName: string; uiMode: "SIMPLE" | "STANDARD" };
  board: { date: string; timezone: string; doses: Dose[]; courses: CourseSummary[] };
};

export async function request<T>(path: string, token?: string, body?: Record<string, unknown>): Promise<T> {
  if (!server || (!server.startsWith("https://") && !(__DEV__ && server.startsWith("http://")))) {
    throw new ApiError(0, "Chưa cấu hình địa chỉ máy chủ Team Medici cho bản cài này.");
  }
  const response = await fetch(`${server}${path}`, {
    method: body ? "POST" : "GET",
    headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new ApiError(response.status, result.error ?? "Máy chủ chưa xử lý được yêu cầu.");
  return result;
}

export const messageFor = (error: unknown) => error instanceof ApiError ? error.message : "Chưa kết nối được. Vui lòng thử lại.";
