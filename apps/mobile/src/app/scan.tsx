import { useRef } from "react";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { TeamMediciLogo } from "../components/TeamMediciLogo";

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const used = useRef(false);

  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={styles.container}>
      <View style={styles.banner}>
        <TeamMediciLogo size={36} onDark />
        <Text style={styles.label}>
          Đưa mã QR trên màn hình web Team Medici vào giữa khung xanh.
        </Text>
      </View>

      {permission?.granted ? (
        <View style={styles.cameraWrap}>
          <CameraView
            style={styles.camera}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={({ data }) => {
              const token = data.match(/^teammedici:pair:([a-f0-9]{64})$/)?.[1];
              if (!token || used.current) return;
              used.current = true;
              router.dismissTo({ pathname: "/", params: { pairing: token } });
            }}
          />
          <View pointerEvents="none" style={styles.reticleOverlay}>
            <View style={styles.reticle}>
              <View style={[styles.corner, styles.topLeft]} />
              <View style={[styles.corner, styles.topRight]} />
              <View style={[styles.corner, styles.bottomLeft]} />
              <View style={[styles.corner, styles.bottomRight]} />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.accessCard}>
          <Text style={styles.accessTitle}>Cần quyền truy cập máy ảnh</Text>
          <Text style={styles.accessText}>
            Team Medici chỉ dùng máy ảnh để quét mã QR ghép hồ sơ gia đình, không lưu ảnh hay video.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission())
            }
            style={({ pressed }) => [styles.primaryBtn, pressed && { opacity: 0.85 }]}
          >
            <Text style={styles.primaryBtnText}>
              {permission?.canAskAgain === false ? "Mở cài đặt thiết bị" : "Cho phép dùng máy ảnh"}
            </Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#063B2F", padding: 18, gap: 16 },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 16,
    padding: 14,
  },
  label: { flex: 1, fontSize: 15, lineHeight: 21, color: "#E6F6F0", fontWeight: "600" },
  cameraWrap: { flex: 1, borderRadius: 22, overflow: "hidden", position: "relative", borderWidth: 1, borderColor: "rgba(201,243,28,0.35)" },
  camera: { flex: 1 },
  reticleOverlay: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, justifyContent: "center", alignItems: "center" },
  reticle: { width: 220, height: 220, position: "relative" },
  corner: { position: "absolute", width: 32, height: 32, borderColor: "#C9F31C", borderWidth: 4 },
  topLeft: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 14 },
  topRight: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 14 },
  bottomLeft: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 14 },
  bottomRight: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 14 },
  accessCard: {
    backgroundColor: "#0E2D24",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#1E5647",
    padding: 20,
    gap: 12,
  },
  accessTitle: { fontSize: 19, fontWeight: "800", color: "#F2FBF7" },
  accessText: { fontSize: 15, lineHeight: 22, color: "#B7DBD0" },
  primaryBtn: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: "#0A8767",
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
  },
  primaryBtnText: { fontSize: 16, fontWeight: "700", color: "#FFFFFF" },
});
