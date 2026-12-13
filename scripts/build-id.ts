import { parseArgs } from "node:util";
import { digest } from "../src/profile.js";
process.stdout.write(
  `${digest(parseArgs({ allowPositionals: true }).positionals[0])}\n`,
);
