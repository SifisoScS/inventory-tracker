/** Request validation helpers. A failed check is an HttpError with the field named. */

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type Row = Record<string, unknown>;
export interface Rule { required?: boolean; partial?: boolean; min?: number; max?: number; values?: string[] }

const missing = (name: string) => new HttpError(400, `${name} is required`);

/** The request body as an object (no body = empty object). */
export function asBody(raw: unknown): Row {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) throw new HttpError(400, "the request body must be a JSON object");
  return raw as Row;
}

/** Refuses read-only and unknown fields, by name. */
export function onlyFields(body: Row, allowed: string[], readOnly: string[] = []): void {
  for (const key of Object.keys(body)) {
    if (readOnly.includes(key)) throw new HttpError(400, `${key} is read-only: the app maintains it`);
    if (!allowed.includes(key)) throw new HttpError(400, `unknown field "${key}"`);
  }
}

/** undefined = not given (keep / default); null = cleared. */
function given(body: Row, name: string, rule: Rule): boolean {
  const v = body[name];
  if (v === undefined) {
    if (rule.required && !rule.partial) throw missing(name);
    return false;
  }
  if (v === null && rule.required) throw missing(name);
  return v !== null;
}

function range(name: string, n: number, rule: Rule): number {
  if (rule.min !== undefined && n < rule.min) throw new HttpError(400, `${name} must be at least ${rule.min}`);
  if (rule.max !== undefined && n > rule.max) throw new HttpError(400, `${name} must be at most ${rule.max}`);
  return n;
}

export function text(body: Row, name: string, rule: Rule = {}): string | null | undefined {
  if (!given(body, name, rule)) return body[name] === null ? null : undefined;
  const v = body[name];
  if (typeof v !== "string") throw new HttpError(400, `${name} must be text`);
  const t = v.trim();
  if (!t) {
    if (rule.required) throw missing(name);
    return null;
  }
  if (rule.values && !rule.values.includes(t)) throw new HttpError(400, `${name} must be one of: ${rule.values.join(", ")}`);
  return t;
}

export function integer(body: Row, name: string, rule: Rule = {}): number | null | undefined {
  if (!given(body, name, rule)) return body[name] === null ? null : undefined;
  const v = body[name];
  if (typeof v !== "number" || !Number.isInteger(v)) throw new HttpError(400, `${name} must be a whole number`);
  return range(name, v, rule);
}

export function decimal(body: Row, name: string, rule: Rule = {}): number | null | undefined {
  if (!given(body, name, rule)) return body[name] === null ? null : undefined;
  const v = body[name];
  if (typeof v !== "number" || !Number.isFinite(v)) throw new HttpError(400, `${name} must be a number`);
  return range(name, v, rule);
}

export function flag(body: Row, name: string, rule: Rule = {}): boolean | null | undefined {
  if (!given(body, name, rule)) return body[name] === null ? null : undefined;
  const v = body[name];
  if (typeof v !== "boolean") throw new HttpError(400, `${name} must be true or false`);
  return v;
}

export function day(body: Row, name: string, rule: Rule = {}): string | null | undefined {
  if (!given(body, name, rule)) return body[name] === null ? null : undefined;
  const v = body[name];
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))) {
    throw new HttpError(400, `${name} must be a date (YYYY-MM-DD)`);
  }
  return v;
}

/** A URL id; anything that is not a positive whole number is simply not found. */
export function idParam(raw: string, label: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new HttpError(404, `${label} not found`);
  return n;
}

/** Drops fields that were not given. */
export function compact(v: Row): Row {
  for (const k of Object.keys(v)) if (v[k] === undefined) delete v[k];
  return v;
}
