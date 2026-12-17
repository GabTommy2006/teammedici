import { z } from "zod";
import { clientIpKey, json, readJson, respond } from "@/lib/http";
import { redeemPairingCode } from "@/lib/pairing";

const deviceName = z.string().trim().min(1).max(80).default("Điện thoại gia đình");
const input = z.union([
  z.strictObject({ qrToken: z.string().regex(/^[a-f0-9]{64}$/), deviceName }),
  z.strictObject({ shortCode: z.string().regex(/^\d{6}$/), deviceName }),
]);

export function POST(request: Request) {
  return respond(async () => {
    const { deviceName: name, ...credentials } = input.parse(await readJson(request));
    return json(await redeemPairingCode(credentials, name, clientIpKey(request)), 201);
  });
}
