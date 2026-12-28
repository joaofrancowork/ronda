/**
 * PGlite has one connection, so it cannot show two people at the same moment. This file runs
 * against a real PostgreSQL server and is skipped when `DATABASE_URL` is not set. CI sets it.
 */
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NOW, STAFF } from "../src/demo/seed.ts";
import { createApp } from "../src/server/app.ts";
import { fromPostgres } from "../src/server/postgres.ts";
import type { Ward } from "../src/server/ward.ts";

const connectionString = process.env.DATABASE_URL;

describe.skipIf(!connectionString)("two wards and two people at once, on PostgreSQL", () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  beforeAll(() => {
    pool = new pg.Pool({ connectionString, max: 10 });
    app = createApp({
      db: fromPostgres(pool),
      drafter: null,
      now: () => new Date(NOW),
      identify: async (request) => request.headers.get("x-staff"),
    });
  });
  afterAll(() => pool.end());

  const send = (staff: string, path: string, method = "GET") =>
    app.request(path, { method, headers: { "x-staff": staff } });

  it("never mixes identities, although connections are shared", async () => {
    const people = Array.from({ length: 40 }, (_, i) => (i % 2 ? STAFF.marta : STAFF.rita));
    const names = await Promise.all(
      people.map(async (staff) => ((await (await send(staff, "/v1/ward")).json()) as Ward).name),
    );
    expect(names).toEqual(people.map((staff) => (staff === STAFF.marta ? "Medicine" : "Surgery")));
  });

  it("records one dose out of eight simultaneous ones", async () => {
    const ward = (await (await send(STAFF.marta, "/v1/ward")).json()) as Ward;
    const task = ward.patients.flatMap((patient) => patient.tasks).find((t) => !t.doneEvent)!;
    const answers = await Promise.all(
      Array.from({ length: 8 }, () => send(STAFF.marta, `/v1/tasks/${task.id}/done`, "POST")),
    );
    expect(answers.map((a) => a.status).sort()).toEqual([200, ...Array(7).fill(409)]);
  });

  it("writes one handover when two people start it together", async () => {
    const ward = (await (await send(STAFF.marta, "/v1/ward")).json()) as Ward;
    const { id } = ward.patients.find((patient) => !patient.handover)!;
    await Promise.all(
      [STAFF.marta, STAFF.tiago].map((s) => send(s, `/v1/patients/${id}/handover`, "POST")),
    );
    const { rows } = await pool.query("select id from handovers where patient_id = $1", [id]);
    expect(rows).toHaveLength(1);
  });
});
