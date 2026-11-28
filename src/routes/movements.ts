import { Router } from "express";
import { DatabaseSync } from "node:sqlite";
import { transaction } from "../db";
import { HttpError, Row, asBody, onlyFields, idParam, integer, text } from "../validate";
import { itemJson } from "./items";

type Mode = "add" | "subtract" | "set";

/** Stock movement: every change to a item's quantity goes through here and is recorded (append-only). */
export function movementsRouter(db: DatabaseSync): Router {
  const router = Router();

  const load = (raw: string): Row => {
    const row = db.prepare("SELECT * FROM items WHERE id = ?").get(idParam(raw, "item")) as Row | undefined;
    if (!row) throw new HttpError(404, "item not found");
    return row;
  };

  function apply(raw: string, body: unknown, type: string, mode: Mode): { entry: Row; item: Row } {
    const row = load(raw);
    const b = asBody(body);
    onlyFields(b, ["quantity","reason"]);
    const quantity = integer(b, "quantity", { required: true, min: mode === "set" ? 0 : 1 }) as number;
    const reason = text(b, "reason", {  }) ?? null;
    const current = row.quantity as number;
    const balance = mode === "add" ? current + quantity : mode === "subtract" ? current - quantity : quantity;
    if (balance < 0) throw new HttpError(409, `not enough quantity: ${current} available, ${quantity} requested`);

    return transaction(db, () => {
      const now = new Date().toISOString();
      db.prepare('UPDATE items SET "quantity" = ?, "updatedAt" = ? WHERE id = ?').run(balance, now, row.id as number);
      const result = db.prepare(
        'INSERT INTO items_movements ("itemId", "type", "change", "balance", "reason", "createdAt") VALUES (?, ?, ?, ?, ?, ?)',
      ).run(row.id as number, type, balance - current, balance, reason, now);
      return {
        entry: db.prepare("SELECT * FROM items_movements WHERE id = ?").get(Number(result.lastInsertRowid)) as Row,
        item: itemJson(db.prepare("SELECT * FROM items WHERE id = ?").get(row.id as number) as Row),
      };
    });
  }

  // Stock received
  router.post("/:id/stock-in", (req, res) => {
    res.status(201).json(apply(req.params.id, req.body, "stock-in", "add"));
  });

  // Stock issued
  router.post("/:id/stock-out", (req, res) => {
    res.status(201).json(apply(req.params.id, req.body, "stock-out", "subtract"));
  });

  // Stock count adjustment
  router.post("/:id/adjust", (req, res) => {
    res.status(201).json(apply(req.params.id, req.body, "adjust", "set"));
  });

  router.get("/:id/movements", (req, res) => {
    const row = load(req.params.id);
    res.json(db.prepare('SELECT * FROM items_movements WHERE "itemId" = ? ORDER BY id').all(row.id as number));
  });

  return router;
}
