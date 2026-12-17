import { z } from "zod";

export const textField = (max: number) => z.string().trim().min(1).max(max);
export const clockTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
export const confirmFields = {
  scheduleId: textField(100),
  date: z.iso.date(),
  time: clockTime.optional(),
  actualAt: z.iso.datetime({ offset: true }).optional(),
};
