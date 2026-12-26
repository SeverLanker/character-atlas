import { atlasAgent } from "./scripts/agent-vite";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

function vendorChunk(id: string) {
  const file = id.replace(/\\/g, "/");
  if (!file.includes("node_modules")) return;
  if (file.includes("/react-dom/") || file.includes("/scheduler/") || file.includes("/react/")) return "react";
  if (file.includes("/lucide-react/")) return "icons";
  if (file.includes("/three/build/three.core.")) return "three-core";
  if (file.includes("/three/")) return "three";
  if (file.includes("/fflate/")) return "zip";
  if (file.includes("/@tauri-apps/")) return "tauri";
  if (file.includes("/idb/")) return "idb";
}

export default defineConfig({
  plugins: [react(), atlasAgent()],
  clearScreen: false,
  server: { host: "127.0.0.1", port: 1420, strictPort: true, watch: { ignored: ["**/deliverables/**", "**/.agent/**"] }, fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/.agent/**"] } },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target: "es2022",
    rollupOptions: { output: { manualChunks: vendorChunk } },
  },
  test: { environment: "node", include: ["src/**/*.test.{ts,tsx}"], setupFiles: ["./src/test-dom-setup.ts"] },
});
