import type { CapacitorConfig } from "@capacitor/cli";

// The IPA loads the same site as the browser build. Override with
// CAPACITOR_SERVER_URL only when you point the app at another server.
const serverUrl = process.env.CAPACITOR_SERVER_URL?.trim() || "https://cartifm.vercel.app";

const config: CapacitorConfig = {
  appId: "com.cartifm.ios",
  appName: "CARTIFM",
  webDir: "www",
  server: { url: serverUrl, cleartext: false },
  ios: { contentInset: "automatic" },
};

export default config;
