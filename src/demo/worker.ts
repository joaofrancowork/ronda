/**
 * The demo has no server to pay for or to go down. This worker runs the production API, the same
 * Hono app, the same SQL and the same access rules, on PostgreSQL compiled to WebAssembly.
 */
import { PGlite } from "@electric-sql/pglite";
import schema from "../../db/migrations/0001_ward.sql?raw";
import { createApp } from "../server/app.ts";
import { fromPGlite } from "../server/pglite.ts";
import type { Ward } from "../server/ward.ts";
import { NOW, STAFF, seed } from "./seed.ts";

export interface WireRequest {
  id: number;
  path: string;
  init: { method: string; headers: Record<string, string>; body?: string };
}
export interface WireResponse {
  id: number;
  status: number;
  body: string;
}

const app = start();

async function start() {
  const pg = new PGlite();
  await pg.exec(schema);
  const db = fromPGlite(pg);
  await seed(db);
  const app = createApp({
    db,
    drafter: null,
    now: () => new Date(NOW),
    // The visitor chooses who to be. A real server only believes a signed token.
    identify: async (request) => request.headers.get("x-demo-staff"),
  });
  await startHandovers(app);
  return app;
}

/** The day nurse has begun: three beds are signed and the worst one has a draft. */
async function startHandovers(app: ReturnType<typeof createApp>) {
  const headers = { "x-demo-staff": STAFF.marta };
  const ward: Ward = await (await app.request("/v1/ward", { headers })).json();
  for (const { id, bed } of ward.patients.filter((patient) => patient.bed <= 4)) {
    const drafted = await app.request(`/v1/patients/${id}/handover`, { method: "POST", headers });
    const { patients }: Ward = await drafted.json();
    const handover = patients.find((patient) => patient.id === id)?.handover;
    if (!handover || bed === 4) continue;
    const body = JSON.stringify({ version: handover.version });
    await app.request(`/v1/handovers/${handover.id}/signature`, { method: "POST", headers, body });
  }
}

self.onmessage = async ({ data }: MessageEvent<WireRequest>) => {
  const response = await (await app).request(data.path, data.init);
  const reply: WireResponse = {
    id: data.id,
    status: response.status,
    body: await response.text(),
  };
  self.postMessage(reply);
};
