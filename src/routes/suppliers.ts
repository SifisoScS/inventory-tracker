import { Router } from "express";
import { DatabaseSync } from "node:sqlite";
import { HttpError, Row, asBody, onlyFields, idParam, compact, text } from "../validate";

const WRITABLE: string[] = ["name","email","phone"];
const READ_ONLY: string[] = [];

/** A stored supplier as JSON. */
export function supplierJson(row: Row): Row {
  return { ...row };
}

/** Supplier endpoints: list, create, read, change, delete. */
export function suppliersRouter(db: DatabaseSync): Router {
  const router = Router();

  const find = (id: number) => db.prepare("SELECT * FROM suppliers WHERE id = ?").get(id) as Row | undefined;
  const load = (raw: string): Row => {
    const row = find(idParam(raw, "supplier"));
    if (!row) throw new HttpError(404, "supplier not found");
    return row;
  };

  function parse(raw: unknown, partial: boolean): Row {
    const body = asBody(raw);
    onlyFields(body, WRITABLE, READ_ONLY);
    return compact({
      name: text(body, "name", { required: true, partial }),
      email: text(body, "email", { partial }),
      phone: text(body, "phone", { partial }),
    });
  }

  /** Rules that need the database: unique values, existing references. */
  function check(v: Row, id = 0): void {
    if (v.name != null && db.prepare('SELECT id FROM suppliers WHERE "name" = ? AND id <> ?').get(v.name as string, id)) {
      throw new HttpError(409, `A supplier with name "${v.name}" already exists`);
    }

  }

  const toDb = (v: unknown) => (typeof v === "boolean" ? (v ? 1 : 0) : v) as string | number | null;

  router.get("/", (_req, res) => {
    res.json((db.prepare("SELECT * FROM suppliers ORDER BY id").all() as Row[]).map(supplierJson));
  });

  router.post("/", (req, res) => {
    const v = parse(req.body, false);

    check(v);
    const now = new Date().toISOString();
    const cols = Object.keys(v);
    const result = db.prepare(
      `INSERT INTO suppliers (${cols.map((c) => `"${c}"`).join(", ")}${cols.length ? ", " : ""}"createdAt", "updatedAt") VALUES (${cols.map(() => "?").join(", ")}${cols.length ? ", " : ""}?, ?)`,
    ).run(...cols.map((c) => toDb(v[c])), now, now);
    res.status(201).json(supplierJson(find(Number(result.lastInsertRowid))!));
  });

  router.get("/:id", (req, res) => {
    res.json(supplierJson(load(req.params.id)));
  });

  router.patch("/:id", (req, res) => {
    const row = load(req.params.id);
    const v = parse(req.body, true);
    const cols = Object.keys(v);
    if (cols.length === 0) throw new HttpError(400, "nothing to change: give at least one of " + WRITABLE.join(", "));
    check(v, row.id as number);
    db.prepare(`UPDATE suppliers SET ${cols.map((c) => `"${c}" = ?`).join(", ")}, "updatedAt" = ? WHERE id = ?`)
      .run(...cols.map((c) => toDb(v[c])), new Date().toISOString(), row.id as number);
    res.json(supplierJson(find(row.id as number)!));
  });

  router.delete("/:id", (req, res) => {
    const row = load(req.params.id);
    if (db.prepare('SELECT id FROM items WHERE "supplierId" = ? LIMIT 1').get(row.id as number)) {
      throw new HttpError(409, "this supplier is still used by items");
    }

    db.prepare("DELETE FROM suppliers WHERE id = ?").run(row.id as number);
    res.status(204).end();
  });

  return router;
}
