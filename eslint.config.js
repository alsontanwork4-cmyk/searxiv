import eslint from "@eslint/js";
import css from "@eslint/css";
import { defineConfig } from "eslint/config";

export default defineConfig([
  { ignores: ["**/.wrangler/"] },
  { files: ["**/*.js"], extends: [eslint.configs.recommended] },
  {
    files: ["web/public/**/*.css"],
    language: "css/css",
    plugins: { css },
    extends: ["css/recommended"],
  },
  {
    files: ["contract/check_samples.js", "web/seed-local.js"],
    languageOptions: { globals: { process: "readonly" } },
  },
  {
    files: ["web/public/**/*.js"],
    languageOptions: { globals: { document: "readonly", navigator: "readonly" } },
  },
  {
    files: ["web/public/offline-worker.js"],
    languageOptions: {
      globals: { caches: "readonly", fetch: "readonly", Request: "readonly", Response: "readonly", URL: "readonly" },
    },
  },
  {
    files: ["web/test/**/*.js"],
    languageOptions: {
      globals: {
        clearTimeout: "readonly",
        document: "readonly",
        fetch: "readonly",
        getComputedStyle: "readonly",
        navigator: "readonly",
        performance: "readonly",
        process: "readonly",
        setTimeout: "readonly",
      },
    },
  },
]);
