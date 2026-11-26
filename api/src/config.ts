import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import path from "node:path";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.env"),
});
