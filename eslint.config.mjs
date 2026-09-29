import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: import.meta.dirname });
const projectConfig = {
  ignores: [".next/**", "node_modules/**", "next-env.d.ts"],
};

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  projectConfig,
];

export default eslintConfig;
