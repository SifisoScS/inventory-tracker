import { Router } from "express";
import { DatabaseSync } from "node:sqlite";
import { Row } from "../validate";
import { itemJson } from "./items";

/** Reports, read-only. */
export function reportsRouter(db: DatabaseSync): Router {
  const router = Router();

  // Items at or below their reorder level
  router.get("/low-stock", (_req, res) => {
    const rows = (db.prepare('SELECT * FROM items WHERE "quantity" <= "reorderLevel" ORDER BY id').all() as Row[]).map(itemJson);
    res.json({ report: "low-stock", count: rows.length, items: rows });
  });

  // Total value of stock on hand
  router.get("/stock-value", (_req, res) => {
    const row = db.prepare('SELECT COALESCE(SUM("quantity" * "unitCost"), 0) AS total, COUNT(*) AS count FROM items').get() as Row;
    res.json({ report: "stock-value", count: row.count, total: Math.round((row.total as number) * 100) / 100 });
  });

  return router;
}
