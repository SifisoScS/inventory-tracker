import { openDatabase } from "./db";
import { createApp } from "./app";

/** Starts the service: PORT (default 3000), DATABASE_PATH (default ./data/inventory-tracker.db). */
export function start() {
  const db = openDatabase(process.env.DATABASE_PATH ?? "./data/inventory-tracker.db");
  const port = Number(process.env.PORT ?? 3000);
  const server = createApp(db).listen(port, () => {
    console.log(`Inventory Tracker running on port ${port}`);
  });
  const stop = () => server.close(() => { db.close(); process.exit(0); });
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  return server;
}

if (require.main === module) start();
