// Deletes the local Academy database and uploads, then reseeds on next start.
// Usage: npm run reset
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.ACADEMY_DATA_DIR || path.join(__dirname, "..", "data");
for (const name of ["academy.db", "academy.db-wal", "academy.db-shm"]) {
  const file = path.join(dataDir, name);
  if (fs.existsSync(file)) fs.rmSync(file);
}
const uploads = path.join(dataDir, "uploads");
if (fs.existsSync(uploads)) {
  for (const f of fs.readdirSync(uploads)) fs.rmSync(path.join(uploads, f));
}
console.log("Local Academy database reset. Start the server to seed fresh data.");
