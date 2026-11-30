// ESLint: the shared @pamirascent/code-governance rules (type-aware through the TypeScript project service).
import { buildproveship } from "@pamirascent/code-governance/eslint";
import { defineConfig } from "eslint/config";

export default defineConfig(
  buildproveship({ tsconfigRootDir: import.meta.dirname }),
  // App binaries are local-only build output.
  { ignores: ["apps/**"] },
);
