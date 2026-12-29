import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // La consola de Payload y las pruebas cargan estos archivos sin entender «@/…»
    files: ["src/payload/**", "src/payload.config.ts", "scripts/**"],
    rules: {
      "@typescript-eslint/no-restricted-imports": ["error", { patterns: [{ group: ["@/*"], allowTypeImports: true, message: "Usa una ruta relativa: la consola de Payload no entiende «@/…»." }] }],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Generadas por Payload (npm run migrate:create)
    "src/migrations/**",
  ]),
]);

export default eslintConfig;
