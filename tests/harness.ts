import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { NOW, STAFF, seed } from "../src/demo/seed.ts";
import { createApp } from "../src/server/app.ts";
import type { Drafter } from "../src/server/drafter.ts";
import { fromPGlite } from "../src/server/pglite.ts";
import type { Patient, Ward } from "../src/server/ward.ts";

const schema = await readFile(new URL("../db/migrations/0001_ward.sql", import.meta.url), "utf8");

export type Person = keyof typeof STAFF;

/** A fresh PostgreSQL, the real schema with its access rules, and the real HTTP app. */
export async function startWard(drafter: Drafter | null = null) {
  const pg = new PGlite();
  await pg.exec(schema);
  const db = fromPGlite(pg);
  await seed(db);
  const app = createApp({
    db,
    drafter,
    now: () => new Date(NOW),
    identify: async (request) => request.headers.get("x-demo-staff"),
  });
  const send = async <T = Ward>(
    who: Person | null,
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const response = await app.request(path, {
      method,
      headers: who ? { "x-demo-staff": STAFF[who] } : {},
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return {
      status: response.status,
      body: (await response.json()) as T & { type?: string; detail?: string },
    };
  };
  const bed = async (number: number, who: Person = "marta"): Promise<Patient> => {
    const { body } = await send(who, "GET", "/v1/ward");
    return body.patients.find((patient) => patient.bed === number)!;
  };
  /** Writes a draft for a bed and returns the patient with it. */
  const draft = async (number: number) => {
    const { id } = await bed(number);
    await send("marta", "POST", `/v1/patients/${id}/handover`);
    return bed(number) as Promise<Patient & { handover: NonNullable<Patient["handover"]> }>;
  };
  return { pg, db, send, bed, draft };
}
