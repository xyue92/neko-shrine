import { openDb } from "./db";
import { createApp } from "./app";

const PORT = Number(process.env.PORT ?? 8787);
const DB_PATH = process.env.NEKO_DB ?? "neko.db";

const db = openDb(DB_PATH);
const app = createApp(db);

app.listen(PORT, () => {
  console.log(`猫の神社 backend listening on http://localhost:${PORT}  (db: ${DB_PATH})`);
});
