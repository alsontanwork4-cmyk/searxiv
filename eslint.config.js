import eslint from "@eslint/js";

export default [
  { ignores: ["**/.wrangler/"] },
  eslint.configs.recommended,
  {
    files: ["contract/check_samples.js", "web/seed-local.js"],
    languageOptions: { globals: { process: "readonly" } },
  },
  {
    files: ["web/test/**/*.js"],
    languageOptions: {
      globals: {
        clearTimeout: "readonly",
        fetch: "readonly",
        process: "readonly",
        setTimeout: "readonly",
      },
    },
  },
];
