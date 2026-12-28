import Anthropic from "@anthropic-ai/sdk";
import { serve } from "@hono/node-server";
import { verify } from "hono/jwt";
import pg from "pg";
import { createApp } from "./app.ts";
import { withClaude } from "./drafter.ts";
import { fromPostgres } from "./postgres.ts";

const required = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name}, as in .env.example`);
  return value;
};

const pool = new pg.Pool({ connectionString: required("DATABASE_URL") });
const secret = required("JWT_SECRET");

const app = createApp({
  db: fromPostgres(pool),
  now: () => new Date(),
  drafter: process.env.DRAFT_WITH_CLAUDE === "true" ? withClaude(new Anthropic()) : null,
  /** The hospital's identity provider signs a token whose subject is the member of staff. */
  async identify(request) {
    const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!token) return null;
    const claims = await verify(token, secret, "HS256").catch(() => null);
    return typeof claims?.sub === "string" ? claims.sub : null;
  },
});

const server = serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 8787) }, ({ port }) =>
  console.log(`Ronda API on http://localhost:${port}`),
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => server.close(() => pool.end()));
}
