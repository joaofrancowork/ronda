/**
 * The slice of PostgreSQL the application needs. `pg` implements it in production and PGlite
 * (PostgreSQL compiled to WebAssembly) implements it in tests and in the browser demo, so the
 * same SQL and the same constraints run in all three.
 */
export interface Queryable {
  query<Row>(sql: string, params?: unknown[]): Promise<{ rows: Row[] }>;
}

export interface Database extends Queryable {
  /** Commits when `work` resolves, rolls back when it throws. */
  transaction<T>(work: (tx: Queryable) => Promise<T>): Promise<T>;
}

/** What PostgreSQL tells us when a constraint refuses a write. */
export interface ConstraintViolation extends Error {
  code: string;
  constraint?: string;
}

export function isConstraintViolation(error: unknown): error is ConstraintViolation {
  return error instanceof Error && "code" in error && String(error.code).startsWith("23");
}
