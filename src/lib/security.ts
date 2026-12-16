import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { prisma } from "@/lib/prisma";
import { RequestError } from "@/lib/http";

const deriveKey = promisify(scrypt);
const sessionPattern = /^[a-f0-9]{64}$/;

export const createToken = () => randomBytes(32).toString("hex");
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const isSessionToken = (token: string | undefined): token is string =>
  Boolean(token && sessionPattern.test(token));

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = (await deriveKey(password, salt, 64)) as Buffer;
  return `${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string | null | undefined) {
  const [salt, hash] = stored?.split(":") ?? [];
  const key = (await deriveKey(password, salt ?? "00000000000000000000000000000000", 64)) as Buffer;
  return Boolean(hash && /^[a-f0-9]{128}$/.test(hash) && timingSafeEqual(key, Buffer.from(hash, "hex")));
}

export async function takeAttempt(key: string, maximum: number, windowSeconds: number) {
  const window = Math.floor(Date.now() / (windowSeconds * 1000));
  const [result] = await prisma.$queryRaw<{ attempts: number }[]>`
    INSERT INTO "RequestLimit" ("key", "window", "attempts") VALUES (${key}, ${window}, 1)
    ON CONFLICT ("key") DO UPDATE SET
      "attempts" = CASE WHEN "RequestLimit"."window" >= EXCLUDED."window"
        THEN LEAST("RequestLimit"."attempts" + 1, ${maximum + 1}) ELSE 1 END,
      "window" = GREATEST("RequestLimit"."window", EXCLUDED."window")
    RETURNING "attempts"`;
  if (result.attempts > maximum) throw new RequestError(429, "Bạn đã thử nhiều lần. Vui lòng thử lại sau.");
}
