import * as path from "path";
import express, { NextFunction, Request, Response } from "express";
import { DatabaseSync } from "node:sqlite";
import { HttpError } from "./validate";
import { suppliersRouter } from "./routes/suppliers";
import { itemsRouter } from "./routes/items";
import { movementsRouter } from "./routes/movements";
import { reportsRouter } from "./routes/reports";

/** The HTTP app over an open database. */
export function createApp(db: DatabaseSync) {
  const app = express();
  app.use(express.json());
  // The user interface (public/): plain HTML, CSS and JavaScript, served beside the API
  app.use(express.static(path.join(__dirname, "..", "public")));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "inventory-tracker" });
  });
  app.use("/suppliers", suppliersRouter(db));
  app.use("/items", itemsRouter(db));
  app.use("/items", movementsRouter(db));
  app.use("/reports", reportsRouter(db));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not found" });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message });
    } else if ((err as { type?: string })?.type === "entity.parse.failed") {
      res.status(400).json({ error: "the request body is not valid JSON" });
    } else {
      console.error(err);
      res.status(500).json({ error: "internal error" });
    }
  });

  return app;
}
