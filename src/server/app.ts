import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Statement } from "../domain/handover.ts";
import { type Database, isConstraintViolation, type Queryable } from "./database.ts";
import type { Drafter } from "./drafter.ts";
import { Problem } from "./problem.ts";
import {
  acceptHandover,
  completeTask,
  editHandover,
  readWard,
  recordForDraft,
  recordVitals,
  saveDraft,
  signHandover,
  writeDraft,
} from "./ward.ts";

export interface Dependencies {
  db: Database;
  /** The verified identity behind a request, or null. */
  identify(request: Request): Promise<string | null>;
  now(): Date;
  drafter: Drafter | null;
}

const Vitals = z.object({
  breaths: z.number().int().min(1).max(80),
  oxygen: z.number().int().min(50).max(100),
  onOxygen: z.boolean(),
  systolic: z.number().int().min(40).max(300),
  pulse: z.number().int().min(20).max(250),
  alert: z.boolean(),
  temperature: z.number().min(25).max(45),
});
const Version = z.object({ version: z.number().int().positive() });
const Edit = Version.extend({
  statements: z
    .array(
      z.object({
        text: z.string().max(400),
        cites: z.array(z.templateLiteral([z.enum(["e", "t"]), z.number().int()])).max(20),
      }),
    )
    .max(20),
});

export function createApp({ db, identify, now, drafter }: Dependencies) {
  const app = new Hono();

  /** Runs a query as one person. PostgreSQL decides what that person can see. */
  const as = async <T>(c: Context, work: (tx: Queryable, now: string) => Promise<T>) => {
    const staffId = await identify(c.req.raw);
    if (!staffId) throw new Problem(401, "sign-in", "Sign in to see the ward.");
    return db.transaction(async (tx) => {
      await tx.query("select set_config('app.staff_id', $1, true)", [staffId]);
      await tx.query("set local role ronda_app");
      return work(tx, now().toISOString());
    });
  };
  /** Writes answer with the ward as it is now, so a screen is never behind its own action. */
  const change = (c: Context, work: (tx: Queryable, now: string) => Promise<unknown>) =>
    as(c, async (tx, at) => {
      await work(tx, at);
      return c.json(await readWard(tx, at));
    });

  app.get("/v1/ward", async (c) => c.json(await as(c, readWard)));

  app.post("/v1/patients/:id/observations", async (c) => {
    const [id, vitals] = [uuid(c), await body(c, Vitals)];
    return change(c, (tx, at) => recordVitals(tx, id, vitals, at));
  });
  app.post("/v1/tasks/:id/done", (c) => {
    const id = z.coerce.number().int().positive().safeParse(c.req.param("id"));
    if (!id.success) throw new Problem(404, "task-not-found", "There is no such task here.");
    return change(c, (tx, at) => completeTask(tx, id.data, at));
  });
  app.post("/v1/patients/:id/handover", async (c) => {
    const id = uuid(c);
    const record = await as(c, (tx, at) => recordForDraft(tx, id, at));
    const draft = await writeDraft(record, drafter);
    return change(c, (tx) => saveDraft(tx, id, draft, record));
  });
  app.put("/v1/handovers/:id", async (c) => {
    const [id, edit] = [uuid(c), await body(c, Edit)];
    const statements: Statement[] = edit.statements;
    return change(c, (tx, at) => editHandover(tx, id, edit.version, statements, at));
  });
  app.post("/v1/handovers/:id/signature", async (c) => {
    const [id, { version }] = [uuid(c), await body(c, Version)];
    return change(c, (tx, at) => signHandover(tx, id, version, at));
  });
  app.post("/v1/handovers/:id/acceptance", async (c) => {
    const [id, { version }] = [uuid(c), await body(c, Version)];
    return change(c, (tx, at) => acceptHandover(tx, id, version, at));
  });

  app.notFound(() =>
    new Problem(404, "not-found", "There is nothing at this address.").toResponse(),
  );
  app.onError((error) => toProblem(error).toResponse());
  return app;
}

function uuid(c: Context): string {
  const id = z.uuid().safeParse(c.req.param("id"));
  if (!id.success) throw new Problem(404, "not-found", "There is nothing at this address.");
  return id.data;
}

async function body<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) throw new Problem(400, "invalid-request", z.prettifyError(parsed.error));
  return parsed.data;
}

function toProblem(error: Error): Problem {
  if (error instanceof Problem) return error;
  if (isConstraintViolation(error)) {
    switch (error.constraint) {
      case "a_task_is_done_once":
        return new Problem(409, "already-done", "A colleague already did this. Nothing was added.");
      case "one_open_handover":
        return new Problem(409, "changed-meanwhile", "Someone is writing this handover too.");
      case "signed_before_accepted":
        return new Problem(409, "not-signed", "This handover is not signed yet.");
      case "another_person_accepts":
        return new Problem(409, "same-person", "Another person has to accept what you signed.");
    }
  }
  console.error(error);
  return new Problem(500, "unexpected", "Something failed on our side. Nothing was saved.");
}
