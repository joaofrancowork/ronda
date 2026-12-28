import { beforeEach, describe, expect, it } from "vitest";
import type { Drafter } from "../src/server/drafter.ts";
import { startWard } from "./harness.ts";

let ward: Awaited<ReturnType<typeof startWard>>;
beforeEach(async () => {
  ward = await startWard();
});

const vitals = {
  breaths: 16,
  oxygen: 98,
  onOxygen: false,
  systolic: 120,
  pulse: 70,
  alert: true,
  temperature: 36.8,
};

describe("who sees what", () => {
  it("shows each person their own ward", async () => {
    const [marta, rita] = await Promise.all([
      ward.send("marta", "GET", "/v1/ward"),
      ward.send("rita", "GET", "/v1/ward"),
    ]);
    expect([marta.body.name, marta.body.patients.length]).toEqual(["Medicine", 8]);
    expect([rita.body.name, rita.body.patients.length]).toEqual(["Surgery", 3]);
  });

  it("answers a stranger's request as if the patient did not exist", async () => {
    const { id } = await ward.bed(4);
    const real = await ward.send("rita", "POST", `/v1/patients/${id}/observations`, vitals);
    const invented = await ward.send(
      "rita",
      "POST",
      `/v1/patients/${crypto.randomUUID()}/observations`,
      vitals,
    );
    expect(real).toEqual(invented);
    expect(real.status).toBe(404);
  });

  it("asks for an identity", async () => {
    expect((await ward.send(null, "GET", "/v1/ward")).status).toBe(401);
  });

  it("keeps the rule in the database, not only in the API", async () => {
    const { rows } = await ward.db.transaction(async (tx) => {
      await tx.query("set local role ronda_app");
      return tx.query("select id from patients");
    });
    expect(rows).toEqual([]);
  });
});

describe("the record", () => {
  it("cannot be rewritten, even by its owner", async () => {
    await expect(ward.pg.query("update events set details = '{}'")).rejects.toThrow("append-only");
    await expect(ward.pg.query("delete from events")).rejects.toThrow("append-only");
  });

  it("cannot be written in someone else's name", async () => {
    const forged = ward.db.transaction(async (tx) => {
      await tx.query(
        "select set_config('app.staff_id', '00000000-0000-4000-8000-000000000001', true)",
      );
      await tx.query("set local role ronda_app");
      await tx.query(
        `insert into events (ward_id, patient_id, kind, at, recorded_by, details)
         select ward_id, id, 'note', now(), '00000000-0000-4000-8000-000000000002', '{}' from patients limit 1`,
      );
    });
    await expect(forged).rejects.toThrow("row-level security");
  });

  it("records one dose when two people press the button", async () => {
    const task = (await ward.bed(5)).tasks.find((t) => t.title === "Insulin 8 units")!;
    const answers = await Promise.all([
      ward.send("marta", "POST", `/v1/tasks/${task.id}/done`),
      ward.send("tiago", "POST", `/v1/tasks/${task.id}/done`),
    ]);
    expect(answers.map((a) => a.status).sort()).toEqual([200, 409]);
    const doses = (await ward.bed(5)).events.filter(
      (e) => e.kind === "medication" && e.details.text === "Insulin 8 units",
    );
    expect(doses).toHaveLength(1);
  });

  it("refuses impossible measurements", async () => {
    const { id } = await ward.bed(1);
    const answer = await ward.send("marta", "POST", `/v1/patients/${id}/observations`, {
      ...vitals,
      oxygen: 140,
    });
    expect(answer.status).toBe(400);
  });
});

describe("handing over", () => {
  const sign = (id: string, version: number, who: "marta" | "tiago" = "marta") =>
    ward.send(who, "POST", `/v1/handovers/${id}/signature`, { version });
  const accept = (id: string, version: number, who: "marta" | "tiago" = "tiago") =>
    ward.send(who, "POST", `/v1/handovers/${id}/acceptance`, { version });

  it("goes from draft to signed to accepted by someone else", async () => {
    const { handover } = await ward.draft(4);
    expect((await accept(handover.id, 1)).body.type).toBe("not-signed");
    expect((await sign(handover.id, 1)).status).toBe(200);
    expect((await accept(handover.id, 2, "marta")).body.type).toBe("same-person");
    expect((await accept(handover.id, 2)).status).toBe(200);
    expect((await ward.bed(4)).handover).toMatchObject({
      signedBy: "Marta Vale",
      acceptedBy: "Tiago Brandão",
    });
  });

  it("is written and signed by the shift that is leaving", async () => {
    const { handover } = await ward.draft(4);
    const { id } = await ward.bed(5);
    const answers = await Promise.all([
      sign(handover.id, 1, "tiago"),
      ward.send("tiago", "PUT", `/v1/handovers/${handover.id}`, {
        version: 1,
        statements: handover.statements,
      }),
      ward.send("tiago", "POST", `/v1/patients/${id}/handover`),
    ]);
    expect(answers.map((a) => [a.status, a.body.type])).toEqual(
      Array(3).fill([403, "not-on-duty"]),
    );
  });

  it("cannot be signed with something important missing", async () => {
    const { handover } = await ward.draft(4);
    const statements = handover.statements.filter((s) => !s.text.includes("penicillin"));
    const edited = await ward.send("marta", "PUT", `/v1/handovers/${handover.id}`, {
      version: 1,
      statements,
    });
    expect(edited.status).toBe(200);
    const answer = await sign(handover.id, 2);
    expect(answer.body).toMatchObject({
      type: "incomplete",
      detail: "Still missing: Allergic to penicillin.",
    });
  });

  it("refuses an edit with a number that is not in the record", async () => {
    const { handover } = await ward.draft(4);
    const statements = handover.statements.map((s) => ({
      ...s,
      text: s.text.replace("750 mg", "500 mg"),
    }));
    const answer = await ward.send("marta", "PUT", `/v1/handovers/${handover.id}`, {
      version: 1,
      statements,
    });
    expect([answer.status, answer.body.type]).toEqual([422, "not-in-record"]);
  });

  it("notices when two people edit at once", async () => {
    const { handover } = await ward.draft(1);
    const edit = () =>
      ward.send("marta", "PUT", `/v1/handovers/${handover.id}`, {
        version: 1,
        statements: handover.statements,
      });
    expect([(await edit()).status, (await edit()).body.type]).toEqual([200, "changed-meanwhile"]);
  });

  it("goes out of date when something new is recorded, before and after signing", async () => {
    const { id, handover } = await ward.draft(1);
    await sign(handover.id, 1);
    await ward.send("marta", "POST", `/v1/patients/${id}/observations`, vitals);
    expect((await ward.bed(1)).handover?.outdated).toBe(true);
    expect((await accept(handover.id, 2)).body.type).toBe("record-changed");
    const again = await ward.draft(1);
    expect(again.handover).toMatchObject({ outdated: false, signedBy: null });
  });

  it("cannot be edited once signed, not even in the database", async () => {
    const { handover } = await ward.draft(1);
    await sign(handover.id, 1);
    await expect(ward.pg.query("update handovers set statements = '[]'")).rejects.toThrow(
      "cannot be edited",
    );
  });
});

describe("a draft written by a model", () => {
  const withDrafter = async (drafter: Drafter) => {
    ward = await startWard(drafter);
    return (await ward.draft(4)).handover;
  };

  it("loses its invented sentences and shows what is missing", async () => {
    const handover = await withDrafter(async (record) => {
      const admission = record.events[0]!.id;
      return [
        { text: "Pneumonia, allergic to penicillin.", cites: [`e${admission}`] },
        { text: "Oxygen is 99% and improving.", cites: [`e${admission}`] },
      ];
    });
    expect(handover.draftedBy).toBe("claude");
    expect(handover.statements.map((s) => s.text)).toEqual(["Pneumonia, allergic to penicillin."]);
    expect(handover.missing).toHaveLength(3);
  });

  it("falls back to rules when the model fails", async () => {
    const handover = await withDrafter(() => Promise.reject(new Error("overloaded")));
    expect(handover).toMatchObject({ draftedBy: "rules", missing: [] });
  });
});
