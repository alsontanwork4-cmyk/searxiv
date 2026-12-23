import { readFileSync } from "node:fs";
import { URL } from "node:url";
import eslint from "@eslint/js";
import css from "@eslint/css";
import { defineConfig } from "eslint/config";

// ESLint validates CSS variables file by file. Supply the shell's shared tokens
// when linting a screen stylesheet so cross-file references are validated too.
const shell = readFileSync(new URL("./web/public/shell.css", import.meta.url), "utf8");
const sharedTokens = shell.match(/^:root \{\n[^}]*^\}/m)?.[0];
if (!sharedTokens) throw new Error("Expected the shared tokens in shell.css");
const tokenLines = sharedTokens.split("\n").length;

export default defineConfig([
  { ignores: ["**/.wrangler/"] },
  { files: ["**/*.js"], extends: [eslint.configs.recommended] },
  {
    files: ["web/public/**/*.css"],
    language: "css/css",
    plugins: { css },
    extends: ["css/recommended"],
    rules: {
      // Motion only adds to a change that already works. Browsers without these switch at once.
      "css/use-baseline": ["error", {
        allowAtRules: ["view-transition", "starting-style"],
        allowProperties: ["view-transition-name", "user-select"],
        allowSelectors: ["view-transition-group", "view-transition-image-pair", "view-transition-old",
          "view-transition-new", "active-view-transition-type"],
      }],
    },
  },
  {
    files: ["web/public/**/*.css"],
    ignores: ["web/public/shell.css"],
    processor: {
      preprocess(source) {
        return [`${sharedTokens}\n${source}`];
      },
      postprocess([messages]) {
        return messages.map(({ line, endLine, ...message }) => ({
          ...message,
          line: Math.max(1, line - tokenLines),
          endLine: endLine ? Math.max(1, endLine - tokenLines) : undefined,
        }));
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
