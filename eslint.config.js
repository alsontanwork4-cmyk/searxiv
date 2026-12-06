import eslint from "@eslint/js";

export default [
  eslint.configs.recommended,
  {
    files: ["contract/check_samples.js"],
    languageOptions: { globals: { process: "readonly" } },
  },
];
