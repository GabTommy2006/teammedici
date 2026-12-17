import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";

export default function Layout() {
  return (
    <>
      <StatusBar style="light" />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#063B2F" },
          headerTintColor: "#F2FBF7",
          headerTitleStyle: { fontWeight: "700" },
        }}
      >
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen
          name="scan"
          options={{ title: "Quét mã QR ghép hồ sơ", headerBackTitle: "Quay lại" }}
        />
      </Stack>
    </>
  );
}
