import { useRef } from "react";
import { CameraView, useCameraPermissions } from "expo-camera";
import { router } from "expo-router";
import { Button, Linking, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function ScanScreen() {
  const [permission, requestPermission] = useCameraPermissions();
  const used = useRef(false);
  return <SafeAreaView edges={["bottom", "left", "right"]} style={styles.container}>
    <Text style={styles.label}>Đưa mã QR trên máy của người thân vào khung hình.</Text>
    {permission?.granted ? <CameraView style={styles.camera} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={({ data }) => {
      const token = data.match(/^teammedici:pair:([a-f0-9]{64})$/)?.[1];
      if (!token || used.current) return;
      used.current = true;
      router.dismissTo({ pathname: "/", params: { pairing: token } });
    }} /> : <View style={styles.access}>
      <Text style={styles.label}>Cho phép dùng máy ảnh để quét mã.</Text>
      <Button color="#16543e" title={permission?.canAskAgain === false ? "Mở cài đặt" : "Cho phép dùng máy ảnh"} onPress={() => void (permission?.canAskAgain === false ? Linking.openSettings() : requestPermission())} />
    </View>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f4f6f2", padding: 18, gap: 14 },
  label: { fontSize: 17, color: "#172820" },
  camera: { flex: 1, borderRadius: 16, overflow: "hidden" },
  access: { gap: 14, paddingVertical: 12 },
});
