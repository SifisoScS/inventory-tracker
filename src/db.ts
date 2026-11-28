import * as fs from "fs";
import * as path from "path";
import { DatabaseSync } from "node:sqlite";

/** Opens (and if needed creates) the database file, with the schema in place. */
export function openDatabase(file: string): DatabaseSync {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    "name" TEXT NOT NULL UNIQUE,
    "email" TEXT,
    "phone" TEXT,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    "sku" TEXT NOT NULL UNIQUE,
    "name" TEXT NOT NULL,
    "unit" TEXT,
    "unitCost" REAL,
    "reorderLevel" INTEGER,
    "supplierId" INTEGER REFERENCES suppliers(id),
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL
  )`);
  db.exec(`CREATE TABLE IF NOT EXISTS items_movements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    "itemId" INTEGER NOT NULL REFERENCES items(id),
    "type" TEXT NOT NULL,
    "change" INTEGER NOT NULL,
    "balance" INTEGER NOT NULL,
    "reason" TEXT,
    "createdAt" TEXT NOT NULL
  )`);
  return db;
}

/** Runs fn in one transaction: all of it happens, or none of it. */
export function transaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
