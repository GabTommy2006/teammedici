import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function Layout() {
  return <>
    <StatusBar style="dark" />
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="scan" options={{ title: "Quét mã ghép thiết bị", headerBackTitle: "Quay lại" }} />
    </Stack>
  </>;
}
