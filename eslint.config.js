import js from "@eslint/js";
import ts from "typescript-eslint";
export default ts.config(
  { ignores: ["**/dist/**", "**/generated/**", "**/.turbo/**"] },
  js.configs.recommended,
  ...ts.configs.recommended,
);
