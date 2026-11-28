import { Router } from "express";
import { DatabaseSync } from "node:sqlite";
import { HttpError, Row, asBody, onlyFields, idParam, compact, text, decimal, integer } from "../validate";

const WRITABLE: string[] = ["sku","name","unit","unitCost","reorderLevel","supplierId"];
const READ_ONLY: string[] = ["quantity"];

/** A stored item as JSON. */
export function itemJson(row: Row): Row {
  return { ...row };
}

/** Item endpoints: list, create, read, change, delete. */
export function itemsRouter(db: DatabaseSync): Router {
  const router = Router();

  const find = (id: number) => db.prepare("SELECT * FROM items WHERE id = ?").get(id) as Row | undefined;
  const load = (raw: string): Row => {
    const row = find(idParam(raw, "item"));
    if (!row) throw new HttpError(404, "item not found");
    return row;
  };

  function parse(raw: unknown, partial: boolean): Row {
    const body = asBody(raw);
    onlyFields(body, WRITABLE, READ_ONLY);
    return compact({
      sku: text(body, "sku", { required: true, partial }),
      name: text(body, "name", { required: true, partial }),
      unit: text(body, "unit", { partial }),
      unitCost: decimal(body, "unitCost", { min: 0, partial }),
      reorderLevel: integer(body, "reorderLevel", { min: 0, partial }),
      supplierId: integer(body, "supplierId", { min: 1, partial }),
    });
  }

  /** Rules that need the database: unique values, existing references. */
  function check(v: Row, id = 0): void {
    if (v.sku != null && db.prepare('SELECT id FROM items WHERE "sku" = ? AND id <> ?').get(v.sku as string, id)) {
      throw new HttpError(409, `An item with sku "${v.sku}" already exists`);
    }
    if (v.supplierId != null && !db.prepare("SELECT id FROM suppliers WHERE id = ?").get(v.supplierId as number)) {
      throw new HttpError(400, `supplierId: no supplier has id ${v.supplierId}`);
    }
  }

  const toDb = (v: unknown) => (typeof v === "boolean" ? (v ? 1 : 0) : v) as string | number | null;

  router.get("/", (_req, res) => {
    res.json((db.prepare("SELECT * FROM items ORDER BY id").all() as Row[]).map(itemJson));
  });

  router.post("/", (req, res) => {
    const v = parse(req.body, false);
    if (v.unit === undefined) v.unit = "each";
    if (v.unitCost === undefined) v.unitCost = 0;
    if (v.reorderLevel === undefined) v.reorderLevel = 0;
    check(v);
    const now = new Date().toISOString();
    const cols = Object.keys(v);
    const result = db.prepare(
      `INSERT INTO items (${cols.map((c) => `"${c}"`).join(", ")}${cols.length ? ", " : ""}"createdAt", "updatedAt") VALUES (${cols.map(() => "?").join(", ")}${cols.length ? ", " : ""}?, ?)`,
    ).run(...cols.map((c) => toDb(v[c])), now, now);
    res.status(201).json(itemJson(find(Number(result.lastInsertRowid))!));
  });

  router.get("/:id", (req, res) => {
    res.json(itemJson(load(req.params.id)));
  });

  router.patch("/:id", (req, res) => {
    const row = load(req.params.id);
    const v = parse(req.body, true);
    const cols = Object.keys(v);
    if (cols.length === 0) throw new HttpError(400, "nothing to change: give at least one of " + WRITABLE.join(", "));
    check(v, row.id as number);
    db.prepare(`UPDATE items SET ${cols.map((c) => `"${c}" = ?`).join(", ")}, "updatedAt" = ? WHERE id = ?`)
      .run(...cols.map((c) => toDb(v[c])), new Date().toISOString(), row.id as number);
    res.json(itemJson(find(row.id as number)!));
  });

  router.delete("/:id", (req, res) => {
    const row = load(req.params.id);

    if (db.prepare('SELECT id FROM items_movements WHERE "itemId" = ? LIMIT 1').get(row.id as number)) {
      throw new HttpError(409, "this item has stock movement history and cannot be deleted");
    }
    db.prepare("DELETE FROM items WHERE id = ?").run(row.id as number);
    res.status(204).end();
  });

  return router;
}
