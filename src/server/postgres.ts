import pg from "pg";
import type { Database } from "./database.ts";

// `bigint` arrives as a string by default. Cents fit in a double up to 90 trillion euros.
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export function fromPostgres(pool: pg.Pool): Database {
  return {
    query: async (sql, params) => ({ rows: (await pool.query(sql, params)).rows }),
    async transaction(work) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const result = await work({
          query: async (sql, params) => ({ rows: (await client.query(sql, params)).rows }),
        });
        await client.query("commit");
        return result;
      } catch (error) {
        await client.query("rollback");
        throw error;
      } finally {
        client.release();
      }
    },
  };
}
