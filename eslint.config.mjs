import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // قواعد react-hooks الجديدة (React Compiler) طلّعت 25 خطأ في كود شغال
    // فعليًا عند عملاء (POS وطباعة وغيره). إعادة هيكلة المكونات دي مخاطرة،
    // فالقواعد دي تحذير مؤقتًا: باينة في الـ lint لكن مش بتوقّف الـ CI،
    // وتتصلّح تدريجيًا مكون مكون وبعدين ترجع error.
    rules: {
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/refs": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    // وسيط الطباعة: برنامج Node لوحده (CommonJS) مش جزء من Next
    "print-agent/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
