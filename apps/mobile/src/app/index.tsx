import { useCallback, useEffect, useRef, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { Alert, AppState, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ApiError, messageFor, request, type DeviceView, type Dose } from "../api";

const storageKey = "teammedici-device-v1";
const statusText = { OVERDUE: "Quá giờ", DUE: "Đến giờ", UPCOMING: "Sắp tới", TAKEN: "Đã uống" };
const timingText = { EARLY: "Sớm hơn lịch", LATE: "Muộn hơn lịch", ON_TIME: "Đúng giờ" };

function actualTime(value: string, date: string, timezone: string) {
  const actual = new Date(value);
  const actualDate = new Intl.DateTimeFormat("sv-SE", { timeZone: timezone, dateStyle: "short" }).format(actual);
  return new Intl.DateTimeFormat("vi-VN", { timeZone: timezone, timeStyle: "short", ...(actualDate === date ? {} : { dateStyle: "short" }) }).format(actual);
}

function Action({ label, onPress, secondary, disabled }: { label: string; onPress: () => void; secondary?: boolean; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.action, secondary && styles.secondary, pressed && styles.pressed, disabled && styles.disabled]}>
    <Text style={[styles.actionText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}

export default function HomeScreen() {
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

  useEffect(() => {
    void SecureStore.getItemAsync(storageKey).then(setToken, () => { setError("Không đọc được kết nối đã lưu."); setToken(null); });
  }, []);

  const load = useCallback(async (session: string) => {
    try {
      setDevice(await request<DeviceView>("/api/device", session));
      setError("");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        await SecureStore.deleteItemAsync(storageKey).catch(() => undefined);
        setDevice(undefined);
        setToken(null);
      }
      setError(messageFor(error));
    }
  }, []);

  useEffect(() => {
    if (!token) return;
    const initial = setTimeout(() => void load(token), 0);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") void load(token); });
    const timer = setInterval(() => { if (AppState.currentState === "active") void load(token); }, 30_000);
    return () => { clearTimeout(initial); subscription.remove(); clearInterval(timer); };
  }, [load, token]);

  const connect = useCallback(async (credentials: { qrToken: string } | { shortCode: string }) => {
    setBusy(true);
    setError("");
    try {
      const result = await request<{ deviceToken: string }>("/api/auth/pair-device", undefined, { ...credentials, deviceName: "Điện thoại Team Medici" });
      await SecureStore.setItemAsync(storageKey, result.deviceToken);
      setToken(result.deviceToken);
    } catch (error) { setError(messageFor(error)); }
    finally { setBusy(false); }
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
      if (!match) { setError("Nhập giờ theo dạng HH:MM, ví dụ 08:05."); return; }
      const date = new Date();
      date.setHours(Number(match[1]), Number(match[2]), 0, 0);
      actualAt = date.toISOString();
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await request<{ timing: keyof typeof timingText; actualAt: string }>("/api/device", token, { action: "confirm", scheduleId: dose.scheduleId, date: dose.date, time: dose.time, actualAt });
      setEditing(undefined);
      await load(token);
      setNotice(`Đã ghi nhận lúc ${actualTime(result.actualAt, dose.date, device.board.timezone)}. ${timingText[result.timing]}.`);
    } catch (error) { setError(messageFor(error)); }
    finally { setBusy(false); }
  }

  function disconnect() {
    if (!token) return;
    const session = token;
    Alert.alert("Ngắt kết nối thiết bị?", "Bạn sẽ cần mã mới để mở lại hồ sơ trên điện thoại này.", [
      { text: "Giữ kết nối", style: "cancel" },
      { text: "Ngắt kết nối", style: "destructive", onPress: async () => {
        try {
          await request("/api/device", session, { action: "disconnect" });
          await SecureStore.deleteItemAsync(storageKey);
          setDevice(undefined); setToken(null); setNotice(""); setEditing(undefined);
        } catch (error) { setError(messageFor(error)); }
      } },
    ]);
  }

  async function refresh() {
    if (!token) return;
    setRefreshing(true);
    await load(token);
    setRefreshing(false);
  }

  if (token !== null && !device) return <SafeAreaView style={styles.safe}><View style={styles.content}>
    <Text style={styles.title}>Lịch thuốc</Text><Text style={styles.body}>{error || "Đang tải lịch thuốc…"}</Text>
    {error && token && <Action label="Thử lại" onPress={() => void refresh()} />}
  </View></SafeAreaView>;

  if (!device) return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.brand}>Team Medici</Text>
    <Text style={styles.title}>Kết nối hồ sơ</Text>
    <Text style={styles.body}>Nhờ người thân mở mã ghép thiết bị. Bạn có thể quét mã QR hoặc nhập sáu chữ số.</Text>
    <Text style={styles.label}>Mã ghép thiết bị</Text>
    <TextInput style={styles.input} accessibilityLabel="Mã ghép thiết bị" value={code} keyboardType="number-pad" autoCorrect={false} maxLength={6} onChangeText={value => setCode(value.replace(/\D/g, ""))} />
    <Action label={busy ? "Đang kết nối…" : "Kết nối"} disabled={busy || code.length !== 6} onPress={() => void connect({ shortCode: code })} />
    <Action label="Quét mã QR" secondary disabled={busy} onPress={() => router.push("/scan")} />
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
  </ScrollView></SafeAreaView>;

  const doses = device.board.doses;
  const taken = doses.filter(dose => dose.status === "TAKEN").length;
  const next = doses.find(dose => dose.status === "OVERDUE") ?? doses.find(dose => dose.status === "DUE") ?? doses.find(dose => dose.status === "UPCOMING");
  const simple = device.profile.uiMode === "SIMPLE";
  const visible = simple ? (next ? [next] : []) : doses;

  return <SafeAreaView style={styles.safe}><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor="#16543e" />}>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>Lịch thuốc hôm nay</Text>
      <Text style={styles.profile}>{device.profile.displayName}</Text>
    </View>
    {doses.length > 0 && <View style={styles.progress}>
      <Text style={styles.progressText}>Đã uống {taken}/{doses.length} cữ</Text>
      <View style={styles.track} accessible={false}>
        <View style={[styles.fill, { width: `${taken / doses.length * 100}%` }]} />
      </View>
    </View>}
    {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    {visible.map(dose => <View style={[styles.dose, dose.status === "OVERDUE" && styles.overdueDose]} key={dose.id}>
      <View style={styles.doseTop}>
        <View><Text style={[styles.time, simple && styles.largeTime]}>{dose.time}</Text><Text style={styles.timeLabel}>Theo lịch</Text></View>
        <Text style={[styles.status, dose.status === "OVERDUE" && styles.statusOverdue, dose.status === "DUE" && styles.statusDue, dose.status === "TAKEN" && styles.statusTaken]}>{statusText[dose.status]}</Text>
      </View>
      <Text accessibilityRole="header" style={[styles.name, simple && styles.large]}>{dose.name}</Text>
      {dose.dosage ? <Text style={[styles.dosage, simple && styles.largeBody]}>{dose.dosage}</Text> : null}
      {dose.instruction ? <Text style={styles.body}>{dose.instruction}</Text> : null}
      {dose.actualAt && dose.timing ? <View style={styles.actual}>
        <Text style={styles.label}>Uống lúc {actualTime(dose.actualAt, dose.date, device.board.timezone)}</Text>
        <Text style={[styles.status, dose.timing === "ON_TIME" ? styles.statusTaken : styles.statusDue]}>{timingText[dose.timing]}</Text>
      </View> : null}
      {dose.status !== "TAKEN" && <>
        <Action label={busy ? "Đang lưu…" : "Tôi vừa uống"} disabled={busy} onPress={() => Alert.alert("Xác nhận đã uống?", dose.name, [{ text: "Quay lại", style: "cancel" }, { text: "Xác nhận", onPress: () => void confirm(dose) }])} />
        {editing?.id === dose.id ? <View style={styles.editing}>
          <Text style={styles.label}>Giờ đã uống hôm nay theo giờ trên điện thoại</Text>
          <TextInput accessibilityLabel="Giờ đã uống" style={styles.input} keyboardType="numbers-and-punctuation" placeholder="08:05" placeholderTextColor="#4b6157" maxLength={5} value={hour} onChangeText={setHour} />
          <Action label="Lưu giờ uống" disabled={busy} onPress={() => void confirm(dose, hour)} />
          <Action label="Hủy" secondary onPress={() => setEditing(undefined)} />
        </View> : <Action label="Nhập giờ đã uống" secondary onPress={() => { setHour(""); setEditing(dose); }} />}
      </>}
    </View>)}
    {!visible.length && <View style={styles.dose}><Text accessibilityRole="header" style={styles.name}>{doses.length ? "Đã uống đủ cữ hôm nay" : "Hôm nay chưa có cữ thuốc"}</Text></View>}
    {!simple && !!device.board.courses.length && <View style={styles.editing}>
      <Text style={styles.label}>Chuỗi ngày theo lịch thuốc</Text>
      {device.board.courses.map(course => <Text key={course.scheduleId} style={styles.body}>{course.name} · {course.streak} ngày</Text>)}
    </View>}
    <Action label="Ngắt kết nối thiết bị" secondary onPress={disconnect} />
  </ScrollView></SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f6f5ef" },
  content: { width: "100%", maxWidth: 660, alignSelf: "center", padding: 20, paddingBottom: 34, gap: 14 },
  heading: { gap: 4, paddingTop: 6 },
  brand: { color: "#16543e", fontSize: 19, fontWeight: "700" },
  title: { color: "#172820", fontSize: 32, fontWeight: "700" },
  profile: { color: "#4b6157", fontSize: 18, fontWeight: "600" },
  body: { color: "#4b6157", fontSize: 17, lineHeight: 25 },
  label: { color: "#172820", fontSize: 17, fontWeight: "600" },
  name: { fontSize: 23, fontWeight: "700", color: "#172820" },
  large: { fontSize: 31 },
  dosage: { color: "#172820", fontSize: 19, fontWeight: "600" },
  largeBody: { fontSize: 23 },
  progress: { gap: 7, paddingVertical: 6 },
  progressText: { color: "#16543e", fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] },
  track: { height: 6, borderRadius: 3, backgroundColor: "#d6e3d7", overflow: "hidden" },
  fill: { height: "100%", backgroundColor: "#16543e", borderRadius: 3 },
  time: { color: "#172820", fontSize: 26, fontWeight: "700", fontVariant: ["tabular-nums"] },
  largeTime: { fontSize: 39 },
  timeLabel: { color: "#4b6157", fontSize: 15 },
  doseTop: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
  status: { flexShrink: 1, color: "#4b6157", backgroundColor: "#eef1eb", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7, fontSize: 16, fontWeight: "600" },
  statusOverdue: { color: "#882e2b", backgroundColor: "#f7e9e5" },
  statusDue: { color: "#775312", backgroundColor: "#f6eedb" },
  statusTaken: { color: "#16543e", backgroundColor: "#e4efe6" },
  actual: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  dose: { padding: 18, gap: 12, borderWidth: 1, borderColor: "#d5dcd2", borderRadius: 16, backgroundColor: "#fffefa" },
  overdueDose: { borderColor: "#e3c9c2" },
  editing: { gap: 10 },
  input: { minHeight: 54, borderWidth: 1, borderColor: "#aabbaf", backgroundColor: "#fffefa", borderRadius: 10, paddingHorizontal: 14, fontSize: 22, color: "#172820" },
  action: { minHeight: 56, borderRadius: 12, backgroundColor: "#16543e", paddingVertical: 12, paddingHorizontal: 16, justifyContent: "center", alignItems: "center" },
  actionText: { fontSize: 18, fontWeight: "700", color: "#fff", textAlign: "center" },
  secondary: { backgroundColor: "#e4efe6" },
  secondaryText: { color: "#16543e" },
  pressed: { opacity: .82 },
  disabled: { opacity: .55 },
  error: { color: "#882e2b", backgroundColor: "#f7e9e5", borderRadius: 10, padding: 12, fontSize: 16 },
  notice: { color: "#16543e", backgroundColor: "#e4efe6", borderRadius: 10, padding: 12, fontSize: 16 },
});
