import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";

// 宽松起步：只拦真正的错误，风格类规则暂不开启。
export default tseslint.config(
  { ignores: ["dist", "node_modules", "src-tauri", "deliverables", "scripts/**/*.ps1"] },
  {
    files: ["**/*.{ts,tsx,js,mjs}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2022, globals: { ...globals.browser, ...globals.node } },
    plugins: { "react-hooks": reactHooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/ban-ts-comment": ["error", { "ts-nocheck": "allow-with-description" }],
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-unused-expressions": "off",
      "no-empty": ["error", { allowEmptyCatch: true }],
    },
  },
  {
    files: ["src/{dossier,history,history-labels,agent-api,agent-contract,character-import,backup-codec}.ts", "src/koma/engine/{live2dMath,live2dWarp,live2dTurn,live2dDeform}.ts"],
    rules: {
      "no-restricted-imports": ["error", {
        patterns: [{
          group: ["react", "react/*", "idb", "@tauri-apps/*", "**/storage", "**/useLibraryHistory", "**/components/*", "**/hooks/*"],
          message: "核心规则通过参数接收数据与操作，界面和平台依赖留在适配层。",
        }],
      }],
    },
  },
);
