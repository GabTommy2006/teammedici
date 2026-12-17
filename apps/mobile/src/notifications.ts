import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { Dose } from "./api";

const CHANNEL_ID = "medication-reminders";
const ID_PREFIX = "teammedici-dose:";

let initialized = false;

export async function ensureNotificationSetup() {
  if (!initialized) {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
    initialized = true;
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Nhắc uống thuốc Team Medici",
      description: "Chuông và thông báo ưu tiên cao khi tới giờ uống thuốc",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 350, 200, 350, 200, 350],
      enableVibrate: true,
      bypassDnd: true,
      lightColor: "#C9F31C",
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      sound: "default",
    });
  }
}

export async function getReminderPermission(): Promise<boolean> {
  try {
    const perms = await Notifications.getPermissionsAsync();
    return perms.granted;
  } catch {
    return false;
  }
}

export async function requestReminderPermission(): Promise<boolean> {
  try {
    await ensureNotificationSetup();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

export async function clearAllReminders() {
  try {
    const existing = await Notifications.getAllScheduledNotificationsAsync();
    await Promise.all(
      existing
        .filter(item => item.identifier.startsWith(ID_PREFIX))
        .map(item => Notifications.cancelScheduledNotificationAsync(item.identifier).catch(() => undefined)),
    );
  } catch {
    // Ignore when notifications are unavailable
  }
}

export async function syncDoseReminders(doses: Dose[], profileName: string): Promise<number> {
  try {
    await ensureNotificationSetup();
    const granted = await getReminderPermission();
    if (!granted) return 0;

    await clearAllReminders();

    const nowMs = Date.now();
    let scheduled = 0;

    for (const dose of doses) {
      if (dose.status === "TAKEN") continue;

      const targetIso =
        dose.scheduleType === "INTERVAL" && dose.nextEligibleAt
          ? dose.nextEligibleAt
          : dose.scheduledAt;
      if (!targetIso) continue;

      const triggerMs = new Date(targetIso).getTime();
      if (!Number.isFinite(triggerMs) || triggerMs <= nowMs + 5_000) continue;

      const dosagePart = dose.dosage ? ` (${dose.dosage})` : "";
      const instructionPart = dose.instruction ? ` · ${dose.instruction}` : "";

      await Notifications.scheduleNotificationAsync({
        identifier: `${ID_PREFIX}${dose.id}`,
        content: {
          title: `Đến giờ uống thuốc — ${profileName}`,
          body: `${dose.name}${dosagePart} lúc ${dose.time}${instructionPart}`,
          sound: "default",
          priority: Notifications.AndroidNotificationPriority.MAX,
          data: { doseId: dose.id, scheduleId: dose.scheduleId },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(triggerMs),
          channelId: Platform.OS === "android" ? CHANNEL_ID : undefined,
        },
      });
      scheduled += 1;
    }

    return scheduled;
  } catch {
    return 0;
  }
}

export async function sendTestReminder(profileName: string): Promise<boolean> {
  try {
    const granted = await requestReminderPermission();
    if (!granted) return false;

    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Chuông thử Team Medici — ${profileName}`,
        body: "Đây là thông báo mẫu khi tới giờ uống thuốc. Bấm vào để mở lịch thuốc!",
        sound: "default",
        priority: Notifications.AndroidNotificationPriority.MAX,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 5,
        repeats: false,
        channelId: Platform.OS === "android" ? CHANNEL_ID : undefined,
      },
    });
    return true;
  } catch {
    return false;
  }
}
