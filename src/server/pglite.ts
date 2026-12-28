import type { PGlite } from "@electric-sql/pglite";
import type { Database } from "./database.ts";

export function fromPGlite(pg: PGlite): Database {
  return {
    query: (sql, params) => pg.query(sql, params),
    transaction: (work) =>
      pg.transaction((tx) => work({ query: (sql, params) => tx.query(sql, params) })),
  };
}
