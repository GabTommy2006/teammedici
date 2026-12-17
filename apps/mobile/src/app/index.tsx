import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import {
  Alert,
  AppState,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError, messageFor, request, type DeviceView, type Dose } from "../api";
import {
  BellIcon,
  CheckCircleIcon,
  ClockIcon,
  FlameIcon,
  MoonIcon,
  QrIcon,
  ShieldIcon,
  SunIcon,
} from "../components/Icons";
import { TeamMediciLogo } from "../components/TeamMediciLogo";
import {
  clearAllReminders,
  ensureNotificationSetup,
  getReminderPermission,
  requestReminderPermission,
  sendTestReminder,
  syncDoseReminders,
} from "../notifications";
import { darkPalette, lightPalette, type Palette, type ThemeMode } from "../theme";

const storageKey = "teammedici-device-v1";
const themeKey = "teammedici-theme-v1";
const statusText = { OVERDUE: "Quá giờ", DUE: "Đến giờ", UPCOMING: "Sắp tới", TAKEN: "Đã uống" };
const timingText = { EARLY: "Sớm hơn lịch", LATE: "Muộn hơn lịch", ON_TIME: "Đúng giờ" };

function actualTime(value: string, date: string, timezone: string) {
  const actual = new Date(value);
  const actualDate = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, dateStyle: "short" }).format(actual);
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: timezone,
    timeStyle: "short",
    ...(actualDate === date ? {} : { dateStyle: "short" }),
  }).format(actual);
}

function clockOnly(value: string, timezone: string) {
  return new Intl.DateTimeFormat("vi-VN", { timeZone: timezone, timeStyle: "short" }).format(new Date(value));
}

function Action({
  label,
  onPress,
  variant = "primary",
  disabled,
  large,
  icon,
  palette,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
  large?: boolean;
  icon?: React.ReactNode;
  palette: Palette;
}) {
  const bg =
    variant === "primary"
      ? palette.brand
      : variant === "secondary"
        ? palette.brandSoft
        : variant === "danger"
          ? palette.overdueBg
          : "transparent";
  const borderColor =
    variant === "secondary"
      ? palette.brandSoftBorder
      : variant === "danger"
        ? palette.overdueBorder
        : variant === "ghost"
          ? palette.border
          : "transparent";
  const textColor =
    variant === "primary"
      ? palette.onBrand
      : variant === "secondary"
        ? palette.brand
        : variant === "danger"
          ? palette.overdueInk
          : palette.muted;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        large && styles.actionLarge,
        { backgroundColor: bg, borderColor, borderWidth: borderColor === "transparent" ? 0 : 1 },
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {icon}
      <Text style={[styles.actionText, large && styles.actionTextLarge, { color: textColor }]}>{label}</Text>
    </Pressable>
  );
}

export default function HomeScreen() {
  const systemScheme = useColorScheme();
  const [themeOverride, setThemeOverride] = useState<ThemeMode | null>(null);
  const mode: ThemeMode = themeOverride ?? (systemScheme === "dark" ? "dark" : "light");
  const palette = mode === "dark" ? darkPalette : lightPalette;

  const { pairing } = useLocalSearchParams<{ pairing?: string }>();
  const lastQr = useRef<string | undefined>(undefined);
  const [token, setToken] = useState<string | null | undefined>();
  const [device, setDevice] = useState<DeviceView>();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [editing, setEditing] = useState<Dose>();
  const [hour, setHour] = useState("");
  const [notifEnabled, setNotifEnabled] = useState(false);
  const [scheduledCount, setScheduledCount] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    void ensureNotificationSetup().then(() => getReminderPermission()).then(setNotifEnabled).catch(() => undefined);
    void SecureStore.getItemAsync(themeKey)
      .then(saved => {
        if (saved === "light" || saved === "dark") setThemeOverride(saved);
      })
      .catch(() => undefined);
    void SecureStore.getItemAsync(storageKey).then(setToken, () => {
      setError("Không đọc được kết nối đã lưu.");
      setToken(null);
    });
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = mode === "dark" ? "light" : "dark";
    setThemeOverride(next);
    void SecureStore.setItemAsync(themeKey, next).catch(() => undefined);
  }, [mode]);

  const load = useCallback(async (session: string) => {
    try {
      const nextDevice = await request<DeviceView>("/api/device", session);
      setDevice(nextDevice);
      setNowMs(Date.now());
      setError("");
      const granted = await getReminderPermission();
      setNotifEnabled(granted);
      if (granted) {
        setScheduledCount(await syncDoseReminders(nextDevice.board.doses, nextDevice.profile.displayName));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        await SecureStore.deleteItemAsync(storageKey).catch(() => undefined);
        setDevice(undefined);
        setToken(null);
      }
      setError(messageFor(err));
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    const initial = setTimeout(() => void load(token), 0);
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void load(token);
    });
    const timer = setInterval(() => {
      if (AppState.currentState === "active") void load(token);
    }, 30_000);
    return () => {
      clearTimeout(initial);
      subscription.remove();
      clearInterval(timer);
    };
  }, [load, token]);

  const connect = useCallback(async (credentials: { qrToken: string } | { shortCode: string }) => {
    setBusy(true);
    setError("");
    try {
      const result = await request<{ deviceToken: string }>("/api/auth/pair-device", undefined, {
        ...credentials,
        deviceName: "Điện thoại Team Medici",
      });
      await SecureStore.setItemAsync(storageKey, result.deviceToken);
      setCode("");
      setToken(result.deviceToken);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    if (token !== null || !pairing || lastQr.current === pairing) return;
    lastQr.current = pairing;
    router.setParams({ pairing: undefined });
    void connect({ qrToken: pairing });
  }, [connect, pairing, token]);

  async function confirm(dose: Dose, time?: string) {
    if (!token || !device) return;
    let actualAt: string | undefined;
    if (time !== undefined) {
      const match = time.match(/^([01]\d|2[0-3]):([0-5]\d)$/);
      if (!match) {
        setError("Nhập giờ theo dạng HH:MM, ví dụ 08:05.");
        return;
      }
      const d = new Date();
      d.setHours(Number(match[1]), Number(match[2]), 0, 0);
      actualAt = d.toISOString();
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<{ timing: keyof typeof timingText; actualAt: string }>("/api/device", token, {
        action: "confirm",
        scheduleId: dose.scheduleId,
        date: dose.date,
        time: dose.time,
        actualAt,
      });
      setEditing(undefined);
      await load(token);
      setNotice(`Đã ghi nhận lúc ${actualTime(result.actualAt, dose.date, device.board.timezone)}. ${timingText[result.timing]}.`);
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  function disconnect() {
    if (!token) return;
    const session = token;
    Alert.alert("Ngắt kết nối thiết bị?", "Bạn sẽ cần mã mới để mở lại hồ sơ trên điện thoại này.", [
      { text: "Giữ kết nối", style: "cancel" },
      {
        text: "Ngắt kết nối",
        style: "destructive",
        onPress: async () => {
          try {
            await request("/api/device", session, { action: "disconnect" });
            await clearAllReminders();
            await SecureStore.deleteItemAsync(storageKey);
            setDevice(undefined);
            setToken(null);
            setScheduledCount(0);
            setNotice("");
            setEditing(undefined);
          } catch (err) {
            setError(messageFor(err));
          }
        },
      },
    ]);
  }

  async function refresh() {
    if (!token) return;
    setRefreshing(true);
    await load(token);
    setRefreshing(false);
  }

  async function enableReminders() {
    const granted = await requestReminderPermission();
    setNotifEnabled(granted);
    if (!granted) {
      setError("Bạn chưa cấp quyền thông báo. Hãy bật trong Cài đặt của điện thoại để nhận chuông nhắc.");
      return;
    }
    setError("");
    if (device) {
      const count = await syncDoseReminders(device.board.doses, device.profile.displayName);
      setScheduledCount(count);
      setNotice(count > 0 ? `Đã bật chuông nhắc cho ${count} cữ sắp tới hôm nay.` : "Đã bật quyền thông báo nhắc uống thuốc.");
    }
  }

  async function triggerTestAlarm() {
    if (!device) return;
    const ok = await sendTestReminder(device.profile.displayName);
    if (ok) {
      setNotifEnabled(true);
      setError("");
      setNotice("Sẽ reo chuông thử sau 5 giây — bạn có thể khóa màn hình để kiểm tra!");
    } else {
      setError("Chưa có quyền gửi thông báo. Hãy bấm Bật chuông trước nhé.");
    }
  }

  const maxStreak = useMemo(() => {
    if (!device?.board.courses.length) return 0;
    return Math.max(...device.board.courses.map(c => c.streak));
  }, [device]);

  // Loading state while checking saved device token
  if (token !== null && !device) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
        <View style={styles.loadingWrap}>
          <TeamMediciLogo size={72} palette={palette} />
          <Text style={[styles.loadingTitle, { color: palette.ink }]}>Team Medici</Text>
          <Text style={[styles.body, { color: palette.muted, textAlign: "center" }]}>
            {error || "Đang đồng bộ lịch thuốc của bạn…"}
          </Text>
          {error && token ? (
            <View style={{ width: "100%", marginTop: 8 }}>
              <Action label="Thử kết nối lại" onPress={() => void refresh()} palette={palette} />
            </View>
          ) : null}
        </View>
      </SafeAreaView>
    );
  }

  // Pairing screen (Not paired yet)
  if (!device) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={[styles.heroBanner, { backgroundColor: palette.brandDeep }]}>
            <View style={styles.heroTopRow}>
              <View style={styles.brandRow}>
                <TeamMediciLogo size={46} palette={palette} onDark />
                <View>
                  <Text style={[styles.brandName, { color: palette.heroText }]}>Team Medici</Text>
                  <View style={styles.limeTagRow}>
                    <View style={[styles.limeDot, { backgroundColor: palette.lime }]} />
                    <Text style={[styles.brandSub, { color: palette.heroMuted }]}>Nhắc uống thuốc gia đình</Text>
                  </View>
                </View>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Đổi giao diện sáng tối"
                onPress={toggleTheme}
                style={({ pressed }) => [styles.iconCircle, pressed && styles.pressed]}
              >
                {mode === "dark" ? <SunIcon color={palette.lime} /> : <MoonIcon color={palette.heroText} />}
              </Pressable>
            </View>

            <Text style={[styles.heroHeadline, { color: palette.heroText }]}>Kết nối hồ sơ của bạn</Text>
            <Text style={[styles.heroLead, { color: palette.heroMuted }]}>
              Nhờ người thân mở mã ghép thiết bị trên web Team Medici, sau đó quét mã QR hoặc nhập 6 chữ số bên dưới.
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Action
              label="Quét mã QR bằng máy ảnh"
              variant="primary"
              large
              disabled={busy}
              onPress={() => router.push("/scan")}
              palette={palette}
              icon={<QrIcon size={22} color={palette.onBrand} />}
            />

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              <Text style={[styles.dividerText, { color: palette.muted }]}>hoặc nhập mã 6 chữ số</Text>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
            </View>

            <TextInput
              style={[
                styles.codeInput,
                {
                  backgroundColor: palette.inputBg,
                  borderColor: code.length === 6 ? palette.brand : palette.borderStrong,
                  color: palette.ink,
                },
              ]}
              accessibilityLabel="Mã ghép thiết bị 6 chữ số"
              placeholder="000 000"
              placeholderTextColor={palette.muted}
              value={code}
              keyboardType="number-pad"
              autoCorrect={false}
              maxLength={6}
              onChangeText={value => setCode(value.replace(/\D/g, ""))}
            />

            <Action
              label={busy ? "Đang kết nối…" : "Kết nối bằng mã 6 số"}
              variant="secondary"
              disabled={busy || code.length !== 6}
              onPress={() => void connect({ shortCode: code })}
              palette={palette}
            />

            {error ? (
              <View style={[styles.bannerMsg, { backgroundColor: palette.overdueBg, borderColor: palette.overdueBorder }]}>
                <Text accessibilityRole="alert" style={[styles.bannerText, { color: palette.overdueInk }]}>
                  {error}
                </Text>
              </View>
            ) : null}

            <View style={styles.securityNote}>
              <ShieldIcon size={16} color={palette.brand} />
              <Text style={[styles.securityText, { color: palette.muted }]}>
                Mã ghép chỉ dùng 1 lần, tự hết hạn và có thể ngắt kết nối bất cứ lúc nào.
              </Text>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  // Paired Home Screen
  const doses = device.board.doses;
  const taken = doses.filter(dose => dose.status === "TAKEN").length;
  const progressPct = doses.length > 0 ? Math.round((taken / doses.length) * 100) : 0;
  const next =
    doses.find(dose => dose.status === "OVERDUE") ??
    doses.find(dose => dose.status === "DUE") ??
    doses.find(dose => dose.status === "UPCOMING");
  const simple = device.profile.uiMode === "SIMPLE";
  const visible = simple ? (next ? [next] : []) : doses;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: palette.bg }]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={palette.brand} />
        }
      >
        {/* Deep Emerald Brand Header */}
        <View style={[styles.headerBanner, { backgroundColor: palette.brandDeep }]}>
          <View style={styles.heroTopRow}>
            <View style={styles.brandRow}>
              <TeamMediciLogo size={42} palette={palette} onDark />
              <View style={{ flexShrink: 1 }}>
                <Text style={[styles.headerBrand, { color: palette.heroMuted }]}>Team Medici</Text>
                <Text accessibilityRole="header" style={[styles.headerProfile, { color: palette.heroText }]} numberOfLines={1}>
                  {device.profile.displayName}
                </Text>
              </View>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Đổi giao diện sáng tối"
              onPress={toggleTheme}
              style={({ pressed }) => [styles.iconCircle, pressed && styles.pressed]}
            >
              {mode === "dark" ? <SunIcon color={palette.lime} /> : <MoonIcon color={palette.heroText} />}
            </Pressable>
          </View>

          {doses.length > 0 ? (
            <View style={styles.progressBlock}>
              <View style={styles.progressHeader}>
                <Text style={[styles.progressLabel, { color: palette.heroMuted }]}>Tiến độ hôm nay</Text>
                <Text style={[styles.progressCount, { color: palette.lime }]}>
                  {taken}/{doses.length} cữ ({progressPct}%)
                </Text>
              </View>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${progressPct}%`, backgroundColor: palette.lime }]} />
              </View>
            </View>
          ) : null}
        </View>

        {/* Duolingo-style Fiery Streak Bar */}
        {device.board.courses.length > 0 ? (
          <View style={[styles.streakCard, { backgroundColor: palette.streakSoft, borderColor: palette.streakBorder }]}>
            <View style={styles.streakTop}>
              <View style={styles.streakHeroRow}>
                <View style={[styles.flameCircle, { backgroundColor: palette.streak }]}>
                  <FlameIcon size={22} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={[styles.streakNumber, { color: palette.streak }]}>
                    {maxStreak} ngày liên tiếp
                  </Text>
                  <Text style={[styles.streakSub, { color: palette.muted }]}>
                    {maxStreak > 0 ? "Giữ lửa uống thuốc thật đều nhé!" : "Uống đủ cữ hôm nay để thắp lửa chuỗi ngày"}
                  </Text>
                </View>
              </View>
            </View>
            {!simple && device.board.courses.length > 1 ? (
              <View style={styles.coursePills}>
                {device.board.courses.map(course => (
                  <View
                    key={course.scheduleId}
                    style={[styles.coursePill, { backgroundColor: palette.card, borderColor: palette.streakBorder }]}
                  >
                    <FlameIcon size={14} color={palette.streak} />
                    <Text style={[styles.coursePillText, { color: palette.ink }]}>
                      {course.name} · <Text style={{ color: palette.streak, fontWeight: "800" }}>{course.streak} ngày</Text>
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}

        {notice ? (
          <View style={[styles.bannerMsg, { backgroundColor: palette.takenBg, borderColor: palette.takenBorder }]}>
            <Text accessibilityLiveRegion="polite" style={[styles.bannerText, { color: palette.takenInk }]}>
              {notice}
            </Text>
          </View>
        ) : null}

        {error ? (
          <View style={[styles.bannerMsg, { backgroundColor: palette.overdueBg, borderColor: palette.overdueBorder }]}>
            <Text accessibilityRole="alert" style={[styles.bannerText, { color: palette.overdueInk }]}>
              {error}
            </Text>
          </View>
        ) : null}

        {/* Medication Reminder Bar */}
        <View style={[styles.reminderBar, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <View style={styles.reminderLeft}>
            <View style={[styles.bellCircle, { backgroundColor: palette.brandSoft }]}>
              <BellIcon size={18} color={palette.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.reminderTitle, { color: palette.ink }]}>
                {notifEnabled ? "Chuông nhắc đang bật" : "Chưa bật chuông nhắc"}
              </Text>
              <Text style={[styles.reminderSub, { color: palette.muted }]}>
                {notifEnabled
                  ? scheduledCount > 0
                    ? `Đã hẹn ${scheduledCount} chuông cho các cữ sắp tới`
                    : "Tự động đặt lịch khi có cữ thuốc sắp tới"
                  : "Bật để điện thoại tự đổ chuông khi tới giờ uống"}
              </Text>
            </View>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => void (notifEnabled ? triggerTestAlarm() : enableReminders())}
            style={({ pressed }) => [
              styles.reminderBtn,
              {
                backgroundColor: notifEnabled ? palette.brandSoft : palette.brand,
                borderColor: notifEnabled ? palette.brandSoftBorder : palette.brand,
              },
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.reminderBtnText, { color: notifEnabled ? palette.brand : palette.onBrand }]}>
              {notifEnabled ? "Thử chuông 5s" : "Bật chuông"}
            </Text>
          </Pressable>
        </View>

        {/* Section Title */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: palette.ink }]}>
            {simple ? "Cữ thuốc cần uống tiếp theo" : "Lịch thuốc hôm nay"}
          </Text>
          {simple ? (
            <View style={[styles.modePill, { backgroundColor: palette.brandSoft }]}>
              <Text style={[styles.modePillText, { color: palette.brand }]}>Chữ lớn</Text>
            </View>
          ) : null}
        </View>

        {/* Dose Cards */}
        {visible.map(dose => {
          const isOverdue = dose.status === "OVERDUE";
          const isDue = dose.status === "DUE";
          const isTaken = dose.status === "TAKEN";
          const badgeBg = isOverdue
            ? palette.overdueBg
            : isDue
              ? palette.dueBg
              : isTaken
                ? palette.takenBg
                : palette.upcomingBg;
          const badgeInk = isOverdue
            ? palette.overdueInk
            : isDue
              ? palette.dueInk
              : isTaken
                ? palette.takenInk
                : palette.upcomingInk;
          const cardBorder = isOverdue
            ? palette.overdueBorder
            : isDue
              ? palette.dueBorder
              : isTaken
                ? palette.takenBorder
                : palette.border;
          const cooldownLocked =
            dose.scheduleType === "INTERVAL" &&
            !!dose.nextEligibleAt &&
            new Date(dose.nextEligibleAt).getTime() > nowMs;

          return (
            <View
              key={dose.id}
              style={[
                styles.doseCard,
                { backgroundColor: palette.card, borderColor: cardBorder },
              ]}
            >
              <View style={styles.doseTop}>
                <View style={styles.timeBlock}>
                  <Text style={[styles.timeText, simple && styles.largeTime, { color: palette.ink }]}>
                    {dose.time}
                  </Text>
                  <View style={styles.timeMetaRow}>
                    <ClockIcon size={14} color={palette.muted} />
                    <Text style={[styles.timeLabel, { color: palette.muted }]}>
                      {dose.scheduleType === "INTERVAL" && dose.intervalHours
                        ? `Cách mỗi ${dose.intervalHours} giờ`
                        : "Theo lịch"}
                    </Text>
                  </View>
                </View>

                <View style={[styles.statusBadge, { backgroundColor: badgeBg }]}>
                  <Text style={[styles.statusText, { color: badgeInk }]}>
                    {statusText[dose.status]}
                  </Text>
                </View>
              </View>

              <Text accessibilityRole="header" style={[styles.medName, simple && styles.largeMedName, { color: palette.ink }]}>
                {dose.name}
              </Text>

              {dose.dosage ? (
                <View style={[styles.dosageChip, { backgroundColor: palette.cardAlt }]}>
                  <Text style={[styles.dosageText, simple && styles.largeBody, { color: palette.ink }]}>
                    Liều dùng: {dose.dosage}
                  </Text>
                </View>
              ) : null}

              {dose.instruction ? (
                <Text style={[styles.body, simple && styles.largeBody, { color: palette.muted }]}>
                  {dose.instruction}
                </Text>
              ) : null}

              {cooldownLocked && dose.nextEligibleAt ? (
                <View style={[styles.bannerMsg, { backgroundColor: palette.dueBg, borderColor: palette.dueBorder }]}>
                  <Text style={[styles.bannerText, { color: palette.dueInk }]}>
                    Chưa đủ khoảng cách an toàn. Có thể uống liều tiếp theo từ{" "}
                    {clockOnly(dose.nextEligibleAt, device.board.timezone)}.
                  </Text>
                </View>
              ) : null}

              {dose.actualAt && dose.timing ? (
                <View style={[styles.actualRow, { backgroundColor: palette.takenBg, borderColor: palette.takenBorder }]}>
                  <CheckCircleIcon size={18} color={palette.takenInk} />
                  <Text style={[styles.actualText, { color: palette.takenInk }]}>
                    Đã uống lúc {actualTime(dose.actualAt, dose.date, device.board.timezone)} · {timingText[dose.timing]}
                  </Text>
                </View>
              ) : null}

              {!isTaken ? (
                <View style={styles.doseActions}>
                  <Action
                    label={busy ? "Đang lưu…" : cooldownLocked ? "Chưa tới giờ an toàn" : "Tôi vừa uống"}
                    variant="primary"
                    large={simple}
                    disabled={busy || cooldownLocked}
                    palette={palette}
                    icon={<CheckCircleIcon size={simple ? 24 : 20} color={palette.onBrand} />}
                    onPress={() =>
                      Alert.alert("Xác nhận đã uống thuốc?", `${dose.name}${dose.dosage ? ` (${dose.dosage})` : ""}`, [
                        { text: "Quay lại", style: "cancel" },
                        { text: "Đã uống", onPress: () => void confirm(dose) },
                      ])
                    }
                  />

                  {editing?.id === dose.id ? (
                    <View style={[styles.editBox, { backgroundColor: palette.cardAlt, borderColor: palette.border }]}>
                      <Text style={[styles.editLabel, { color: palette.ink }]}>
                        Nhập giờ bạn đã uống hôm nay (VD: 08:05)
                      </Text>
                      <TextInput
                        accessibilityLabel="Giờ đã uống"
                        style={[
                          styles.timeInput,
                          { backgroundColor: palette.inputBg, borderColor: palette.borderStrong, color: palette.ink },
                        ]}
                        keyboardType="numbers-and-punctuation"
                        placeholder="08:05"
                        placeholderTextColor={palette.muted}
                        maxLength={5}
                        value={hour}
                        onChangeText={setHour}
                      />
                      <View style={styles.editBtnRow}>
                        <View style={{ flex: 1 }}>
                          <Action
                            label="Lưu giờ uống"
                            variant="primary"
                            disabled={busy}
                            onPress={() => void confirm(dose, hour)}
                            palette={palette}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Action
                            label="Hủy"
                            variant="ghost"
                            onPress={() => setEditing(undefined)}
                            palette={palette}
                          />
                        </View>
                      </View>
                    </View>
                  ) : (
                    !cooldownLocked && (
                      <Action
                        label="Nhập giờ đã uống"
                        variant="secondary"
                        onPress={() => {
                          setHour("");
                          setEditing(dose);
                        }}
                        palette={palette}
                      />
                    )
                  )}
                </View>
              ) : null}
            </View>
          );
        })}

        {!visible.length ? (
          <View style={[styles.emptyCard, { backgroundColor: palette.card, borderColor: palette.brandSoftBorder }]}>
            <CheckCircleIcon size={44} color={palette.brand} />
            <Text accessibilityRole="header" style={[styles.emptyTitle, { color: palette.ink }]}>
              {doses.length ? "Hoàn thành tất cả cữ hôm nay!" : "Hôm nay chưa có cữ thuốc"}
            </Text>
            <Text style={[styles.body, { color: palette.muted, textAlign: "center" }]}>
              {doses.length
                ? "Tuyệt vời! Bạn đã uống đủ liều và giữ vững chuỗi ngày chăm sóc sức khỏe."
                : "Khi người thân thêm lịch thuốc trên web Team Medici, lịch sẽ tự xuất hiện ở đây."}
            </Text>
          </View>
        ) : null}

        <View style={styles.footerWrap}>
          <Action label="Ngắt kết nối thiết bị" variant="ghost" onPress={disconnect} palette={palette} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { width: "100%", maxWidth: 660, alignSelf: "center", padding: 16, paddingBottom: 36, gap: 14 },
  loadingWrap: { flex: 1, justifyContent: "center", alignItems: "center", padding: 28, gap: 12 },
  loadingTitle: { fontSize: 24, fontWeight: "800", letterSpacing: -0.3 },

  heroBanner: { borderRadius: 22, padding: 20, gap: 14 },
  headerBanner: { borderRadius: 22, padding: 18, gap: 16 },
  heroTopRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  brandName: { fontSize: 20, fontWeight: "800", letterSpacing: -0.3 },
  limeTagRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
  limeDot: { width: 7, height: 7, borderRadius: 4 },
  brandSub: { fontSize: 13, fontWeight: "600" },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.12)",
    justifyContent: "center",
    alignItems: "center",
  },
  heroHeadline: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5, marginTop: 4 },
  heroLead: { fontSize: 15, lineHeight: 22 },

  headerBrand: { fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6 },
  headerProfile: { fontSize: 22, fontWeight: "800", letterSpacing: -0.3 },

  progressBlock: { gap: 8 },
  progressHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  progressLabel: { fontSize: 14, fontWeight: "600" },
  progressCount: { fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] },
  progressTrack: { height: 9, borderRadius: 5, backgroundColor: "rgba(255,255,255,0.16)", overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: 5 },

  card: { borderRadius: 20, borderWidth: 1, padding: 18, gap: 14 },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 2 },
  dividerLine: { flex: 1, height: 1 },
  dividerText: { fontSize: 13, fontWeight: "600" },
  codeInput: {
    minHeight: 60,
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 16,
    fontSize: 28,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: 6,
    fontVariant: ["tabular-nums"],
  },
  securityNote: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 4 },
  securityText: { flex: 1, fontSize: 13, lineHeight: 18 },

  streakCard: { borderRadius: 18, borderWidth: 1, padding: 14, gap: 10 },
  streakTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  streakHeroRow: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  flameCircle: { width: 42, height: 42, borderRadius: 21, justifyContent: "center", alignItems: "center" },
  streakNumber: { fontSize: 19, fontWeight: "800", letterSpacing: -0.2 },
  streakSub: { fontSize: 13, marginTop: 1 },
  coursePills: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  coursePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  coursePillText: { fontSize: 13, fontWeight: "600" },

  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 2 },
  sectionTitle: { fontSize: 19, fontWeight: "800", letterSpacing: -0.2 },
  modePill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  modePillText: { fontSize: 12, fontWeight: "700" },

  doseCard: { borderRadius: 20, borderWidth: 1.5, padding: 18, gap: 12 },
  doseTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 10 },
  timeBlock: { gap: 2 },
  timeText: { fontSize: 28, fontWeight: "800", fontVariant: ["tabular-nums"], letterSpacing: -0.5 },
  largeTime: { fontSize: 40 },
  timeMetaRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  timeLabel: { fontSize: 13, fontWeight: "600" },
  statusBadge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  statusText: { fontSize: 13, fontWeight: "700" },

  medName: { fontSize: 22, fontWeight: "800", letterSpacing: -0.2 },
  largeMedName: { fontSize: 30 },
  dosageChip: { alignSelf: "flex-start", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  dosageText: { fontSize: 15, fontWeight: "700" },
  body: { fontSize: 15, lineHeight: 22 },
  largeBody: { fontSize: 19, lineHeight: 27 },

  actualRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  actualText: { flex: 1, fontSize: 14, fontWeight: "700" },

  doseActions: { gap: 10, marginTop: 4 },
  editBox: { borderRadius: 14, borderWidth: 1, padding: 14, gap: 10 },
  editLabel: { fontSize: 14, fontWeight: "700" },
  timeInput: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 20,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  editBtnRow: { flexDirection: "row", gap: 10 },

  action: {
    minHeight: 52,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 16,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
  },
  actionLarge: { minHeight: 62, borderRadius: 16 },
  actionText: { fontSize: 16, fontWeight: "700", textAlign: "center" },
  actionTextLarge: { fontSize: 19 },
  pressed: { opacity: 0.82 },
  disabled: { opacity: 0.5 },

  bannerMsg: { borderRadius: 14, borderWidth: 1, padding: 12 },
  bannerText: { fontSize: 14, fontWeight: "600", lineHeight: 20 },

  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 28,
    alignItems: "center",
    gap: 10,
  },
  emptyTitle: { fontSize: 20, fontWeight: "800", textAlign: "center" },
  reminderBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
  },
  reminderLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  bellCircle: { width: 36, height: 36, borderRadius: 18, justifyContent: "center", alignItems: "center" },
  reminderTitle: { fontSize: 14, fontWeight: "800" },
  reminderSub: { fontSize: 12, marginTop: 1, lineHeight: 16 },
  reminderBtn: { borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  reminderBtnText: { fontSize: 13, fontWeight: "700" },
  footerWrap: { marginTop: 8 },
});
