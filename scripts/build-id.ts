import { parseArgs } from "node:util";
import { digest } from "../src/profile.js";
console.log(digest(parseArgs({ allowPositionals: true }).positionals[0]));
