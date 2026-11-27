import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // V4.5 legacy code contains historical `any` and two effect-to-state bridges.
  // Keep warnings visible in CI while migrating them to precise types; don't silently disable checks.
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.{ts,tsx}"],
    rules: { "@typescript-eslint/no-explicit-any": "warn", "react-hooks/set-state-in-effect": "warn" },
  },
  // CommonJS utility scripts legitimately use require(), not ESM imports.
  { files: ["**/*.cjs"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "public/**", // Vendored minified CKEditor, Bootstrap, Chart.js etc.
    "coverage/**",
    "test-logs/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
