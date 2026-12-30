const rawServerUrl = import.meta.env.VITE_GAME_SERVER_URL ?? "ws://localhost:2567";
const derivedApiUrl = rawServerUrl
  .replace(/^wss:\/\//i, "https://")
  .replace(/^ws:\/\//i, "http://")
  .replace(/\/$/, "");

export const clientConfig = {
  serverUrl: rawServerUrl,
  apiBaseUrl: (import.meta.env.VITE_API_BASE_URL ?? derivedApiUrl).replace(/\/$/, ""),
  appName: "ShuttlePulse 3D"
} as const;
