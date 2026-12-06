import css from "@eslint/css";
import eslint from "@eslint/js";
import { defineConfig } from "eslint/config";

export default defineConfig([
  { ignores: ["**/.wrangler/"] },
  { ...eslint.configs.recommended, files: ["**/*.js"] },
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
    files: ["web/test/**/*.js"],
    languageOptions: {
      globals: {
        clearTimeout: "readonly",
        document: "readonly",
        fetch: "readonly",
        getComputedStyle: "readonly",
        navigator: "readonly",
        process: "readonly",
        setTimeout: "readonly",
      },
    },
  },
]);
