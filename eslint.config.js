import { readFileSync } from "node:fs";
import eslint from "@eslint/js";
import css from "@eslint/css";
import { defineConfig } from "eslint/config";

const shellStyles = readFileSync(new globalThis.URL("./web/public/shell.css", import.meta.url), "utf8").trimEnd() + "\n";
const shellLines = shellStyles.split("\n").length - 1;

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
    files: ["web/public/cover.css"],
    // Resolve the shell's custom properties when linting the separate cover stylesheet.
    processor: {
      preprocess(text) {
        return [shellStyles + text];
      },
      postprocess([messages]) {
        return messages.map((message) => message.line > shellLines ? {
          ...message,
          line: message.line - shellLines,
          endLine: message.endLine === undefined ? undefined : message.endLine - shellLines,
        } : message);
      },
    },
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
